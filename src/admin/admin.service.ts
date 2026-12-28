import {
  Injectable,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Logger,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as argon2 from "argon2";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "../auth/auth.service";
import {
  AdminLoginDto,
  ReviewKycDto,
  ToggleWorkerVerifyDto,
  ReviewPayoutDto,
  UpdateBookingAdminDto,
  CreateServiceAdminDto,
  UpdateServiceAdminDto,
  UpdateTicketAdminDto,
  BroadcastNotificationDto,
  CreateUserAdminDto,
  UpdateUserAdminDto,
} from "./dto/admin.dto";
import { KycStatus, PayoutStatus, Role } from "@prisma/client";

@Injectable()
export class AdminService implements OnModuleInit {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit() {
    try {
      const existingAdmin = await this.prisma.user.findFirst({
        where: { role: Role.ADMIN },
      });

      if (!existingAdmin) {
        const email =
          this.configService.get<string>("ADMIN_EMAIL") ||
          "admin@urbanassure.in";
        const password =
          this.configService.get<string>("ADMIN_PASSWORD") ||
          "UrbanAssure@2026";
        const passwordHash = await argon2.hash(password);

        await this.prisma.user.create({
          data: {
            name: "UrbanAssure Admin",
            email,
            phone: "9999999999",
            passwordHash,
            role: Role.ADMIN,
            address: "HQ",
          },
        });
        this.logger.log(`Seeded default ADMIN user: ${email}`);
      }
    } catch (err) {
      this.logger.warn(`Admin seed check skipped: ${err?.message}`);
    }
  }

  async login(dto: AdminLoginDto) {
    const result = await this.authService.login({
      phone: dto.email,
      password: dto.password,
    });

    if (result.user.role !== Role.ADMIN) {
      throw new UnauthorizedException("This account does not have admin privileges");
    }

    return result;
  }

  async getDashboardStats() {
    const [
      totalCustomers,
      totalWorkers,
      onlineWorkers,
      verifiedWorkers,
      totalBookings,
      activeBookings,
      completedBookings,
      pendingKyc,
      pendingPayoutsCount,
      openTickets,
      emergencyTickets,
      completedRevenueAgg,
      pendingPayoutAgg,
      recentBookings,
      recentTickets,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: Role.CUSTOMER } }),
      this.prisma.worker.count(),
      this.prisma.worker.count({ where: { isOnline: true } }),
      this.prisma.worker.count({ where: { isVerified: true } }),
      this.prisma.booking.count(),
      this.prisma.booking.count({
        where: {
          status: {
            in: ["REQUESTED", "ACCEPTED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS", "AWAITING_CONFIRMATION"],
          },
        },
      }),
      this.prisma.booking.count({ where: { status: "COMPLETED" } }),
      this.prisma.kycDocument.count({ where: { status: KycStatus.PENDING } }),
      this.prisma.payoutTransaction.count({ where: { status: PayoutStatus.PENDING } }),
      this.prisma.supportTicket.count({
        where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
      }),
      this.prisma.supportTicket.count({
        where: {
          status: { in: ["OPEN", "IN_PROGRESS"] },
          priority: "EMERGENCY",
        },
      }),
      this.prisma.booking.aggregate({
        where: { status: "COMPLETED" },
        _sum: { amount: true, additionalCost: true },
      }),
      this.prisma.payoutTransaction.aggregate({
        where: { status: PayoutStatus.PENDING },
        _sum: { amount: true },
      }),
      this.prisma.booking.findMany({
        take: 8,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, name: true, phone: true } },
          worker: { select: { id: true, name: true, profession: true, phone: true } },
        },
      }),
      this.prisma.supportTicket.findMany({
        take: 6,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const grossRevenue =
      (completedRevenueAgg._sum.amount || 0) +
      (completedRevenueAgg._sum.additionalCost || 0);
    const platformCommission = Number((grossRevenue * 0.15).toFixed(2));

    return {
      kpis: {
        totalCustomers,
        totalWorkers,
        onlineWorkers,
        verifiedWorkers,
        totalBookings,
        activeBookings,
        completedBookings,
        pendingKyc,
        pendingPayoutsCount,
        pendingPayoutAmount: pendingPayoutAgg._sum.amount || 0,
        openTickets,
        emergencyTickets,
        grossRevenue: Number(grossRevenue.toFixed(2)),
        platformCommission,
      },
      recentBookings,
      recentTickets,
    };
  }

  // --- WORKERS & KYC ---
  async getWorkers(search?: string, filter?: string) {
    const where: any = {};
    if (filter === "online") where.isOnline = true;
    if (filter === "verified") where.isVerified = true;
    if (filter === "unverified") where.isVerified = false;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { profession: { contains: search, mode: "insensitive" } },
        { workingArea: { contains: search, mode: "insensitive" } },
      ];
    }

    return this.prisma.worker.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        service: { select: { id: true, name: true } },
        user: { select: { id: true, email: true, phone: true, avatar: true } },
        kycDocuments: true,
        _count: { select: { bookings: true, payoutTransactions: true } },
      },
    });
  }

  async toggleWorkerVerify(workerId: string, dto: ToggleWorkerVerifyDto) {
    const worker = await this.prisma.worker.findUnique({ where: { id: workerId } });
    if (!worker) throw new NotFoundException("Worker not found");

    const updated = await this.prisma.worker.update({
      where: { id: workerId },
      data: { isVerified: dto.isVerified },
    });

    await this.prisma.notification.create({
      data: {
        workerId: worker.id,
        userId: worker.userId,
        title: dto.isVerified ? "Account Verified" : "Verification Paused",
        message: dto.isVerified
          ? "Your UrbanAssure worker profile is verified. You can now go online and accept jobs."
          : "Your worker verification has been paused by Admin. Please check your KYC documents or contact support.",
        type: "GENERAL",
      },
    });

    return updated;
  }

  async getKycDocuments(status?: string) {
    const where: any = {};
    if (status && status !== "ALL") {
      where.status = status;
    }

    return this.prisma.kycDocument.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        worker: {
          select: {
            id: true,
            name: true,
            phone: true,
            profession: true,
            isVerified: true,
            userId: true,
          },
        },
      },
    });
  }

  async reviewKycDocument(docId: string, dto: ReviewKycDto) {
    const doc = await this.prisma.kycDocument.findUnique({
      where: { id: docId },
      include: { worker: true },
    });
    if (!doc) throw new NotFoundException("KYC document not found");

    if (dto.status === KycStatus.REJECTED && !dto.rejectionReason) {
      throw new BadRequestException("Rejection reason is required when rejecting KYC");
    }

    const updated = await this.prisma.kycDocument.update({
      where: { id: docId },
      data: {
        status: dto.status,
        rejectionReason: dto.status === KycStatus.REJECTED ? dto.rejectionReason : null,
      },
    });

    if (dto.status === KycStatus.VERIFIED) {
      await this.prisma.worker.update({
        where: { id: doc.workerId },
        data: { isVerified: true },
      });
    }

    await this.prisma.notification.create({
      data: {
        workerId: doc.workerId,
        userId: doc.worker.userId,
        title:
          dto.status === KycStatus.VERIFIED
            ? `${doc.documentType} Approved`
            : `${doc.documentType} Rejected`,
        message:
          dto.status === KycStatus.VERIFIED
            ? `Your ${doc.documentType} document has been verified by the UrbanAssure team.`
            : `Your ${doc.documentType} document was rejected: ${dto.rejectionReason}. Please re-upload.`,
        type: "GENERAL",
      },
    });

    return updated;
  }

  // --- BOOKINGS / JOBS ---
  async getBookings(status?: string, search?: string) {
    const where: any = {};
    if (status && status !== "ALL") {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { serviceName: { contains: search, mode: "insensitive" } },
        { address: { contains: search, mode: "insensitive" } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { worker: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    return this.prisma.booking.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, phone: true, email: true } },
        worker: { select: { id: true, name: true, phone: true, profession: true } },
      },
    });
  }

  async updateBooking(bookingId: string, dto: UpdateBookingAdminDto) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException("Booking not found");

    const data: any = {};
    if (dto.status) data.status = dto.status;
    if (dto.workerId) data.workerId = dto.workerId;
    if (dto.declinedReason !== undefined) data.declinedReason = dto.declinedReason;

    return this.prisma.booking.update({
      where: { id: bookingId },
      data,
      include: {
        user: { select: { id: true, name: true, phone: true } },
        worker: { select: { id: true, name: true, phone: true } },
      },
    });
  }

  // --- PAYOUTS ---
  async getPayouts(status?: string) {
    const where: any = {};
    if (status && status !== "ALL") {
      where.status = status;
    }

    return this.prisma.payoutTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        worker: {
          select: {
            id: true,
            name: true,
            phone: true,
            bankName: true,
            accountNumber: true,
            ifscCode: true,
            upiId: true,
            userId: true,
          },
        },
      },
    });
  }

  async reviewPayout(payoutId: string, dto: ReviewPayoutDto) {
    const payout = await this.prisma.payoutTransaction.findUnique({
      where: { id: payoutId },
      include: { worker: true },
    });
    if (!payout) throw new NotFoundException("Payout transaction not found");

    if (payout.status !== PayoutStatus.PENDING) {
      throw new BadRequestException(`Payout is already ${payout.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.payoutTransaction.update({
        where: { id: payoutId },
        data: {
          status: dto.status,
          referenceId: dto.referenceId || payout.referenceId,
          processedAt: dto.status === PayoutStatus.PROCESSED ? new Date() : null,
          failureReason: dto.status === PayoutStatus.FAILED ? dto.failureReason || "Rejected by Admin" : null,
        },
      });

      if (dto.status === PayoutStatus.FAILED && payout.worker.userId) {
        await tx.wallet.update({
          where: { userId: payout.worker.userId },
          data: {
            balance: { increment: payout.amount },
            transactions: {
              create: {
                title: "Payout Refund",
                subtitle: dto.failureReason || "Payout could not be processed",
                amount: payout.amount,
                date: new Date().toLocaleDateString("en-GB"),
                isCredit: true,
              },
            },
          },
        });
      }

      await tx.notification.create({
        data: {
          workerId: payout.workerId,
          userId: payout.worker.userId,
          title:
            dto.status === PayoutStatus.PROCESSED
              ? "Payout Processed"
              : "Payout Failed & Refunded",
          message:
            dto.status === PayoutStatus.PROCESSED
              ? `₹${payout.amount} has been transferred via ${payout.payoutMethod} (Ref: ${updated.referenceId || payout.id}).`
              : `Your payout of ₹${payout.amount} failed (${dto.failureReason || "Bank/UPI issue"}) and has been refunded to your wallet.`,
          type: "PAYMENT",
        },
      });

      return updated;
    });
  }

  // --- SERVICES ---
  async getServices() {
    return this.prisma.service.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { workers: true } } },
    });
  }

  async createService(dto: CreateServiceAdminDto) {
    return this.prisma.service.create({
      data: {
        name: dto.name,
        description: dto.description,
        basePrice: dto.basePrice,
        icon: dto.icon || "build",
        tintColor: dto.tintColor || "#00A86B",
        bannerImage: dto.bannerImage,
        isFeatured: dto.isFeatured ?? false,
        availableSlots: dto.availableSlots || [
          "9:00 AM",
          "11:00 AM",
          "1:00 PM",
          "3:00 PM",
          "5:00 PM",
        ],
      },
    });
  }

  async updateService(serviceId: string, dto: UpdateServiceAdminDto) {
    const existing = await this.prisma.service.findUnique({ where: { id: serviceId } });
    if (!existing) throw new NotFoundException("Service not found");

    return this.prisma.service.update({
      where: { id: serviceId },
      data: dto,
    });
  }

  async deleteService(serviceId: string) {
    const existing = await this.prisma.service.findUnique({ where: { id: serviceId } });
    if (!existing) throw new NotFoundException("Service not found");
    return this.prisma.service.delete({ where: { id: serviceId } });
  }

  // --- SUPPORT & SOS ---
  async getTickets(status?: string, priority?: string) {
    const where: any = {};
    if (status && status !== "ALL") where.status = status;
    if (priority && priority !== "ALL") where.priority = priority;

    return this.prisma.supportTicket.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
  }

  async updateTicket(ticketId: string, dto: UpdateTicketAdminDto) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException("Support ticket not found");

    const updated = await this.prisma.supportTicket.update({
      where: { id: ticketId },
      data: { status: dto.status },
    });

    if (dto.replyMessage && (ticket.workerId || ticket.userId)) {
      await this.prisma.notification.create({
        data: {
          workerId: ticket.workerId,
          userId: ticket.userId,
          title: `Support Update: ${ticket.subject}`,
          message: dto.replyMessage,
          type: ticket.priority === "EMERGENCY" ? "EMERGENCY" : "GENERAL",
        },
      });
    }

    return updated;
  }

  // --- CUSTOMERS & USER MANAGEMENT ---
  async getCustomers(search?: string) {
    return this.getUsers("CUSTOMER", search);
  }

  async getUsers(role?: string, search?: string) {
    const where: any = {};
    if (role && role !== "ALL") {
      where.role = role;
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    return this.prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        createdAt: true,
        wallet: { select: { balance: true } },
        worker: { select: { id: true, profession: true, isVerified: true } },
        _count: { select: { bookings: true } },
      },
    });
  }

  async createUser(dto: CreateUserAdminDto) {
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ phone: dto.phone }, { email: dto.email }] },
    });
    if (existing) {
      throw new BadRequestException("User with this phone or email already exists");
    }

    const passwordHash = await argon2.hash(dto.password);
    const role = dto.role || Role.CUSTOMER;

    return this.prisma.user.create({
      data: {
        name: dto.name,
        phone: dto.phone,
        email: dto.email,
        passwordHash,
        address: dto.address || "Madurai",
        role,
        wallet: {
          create: { balance: 0 },
        },
      },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async updateUser(userId: string, dto: UpdateUserAdminDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.password && dto.password.trim().length > 0) {
      data.passwordHash = await argon2.hash(dto.password);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        address: true,
        role: true,
        createdAt: true,
      },
    });

    if (dto.walletBalance !== undefined && !Number.isNaN(dto.walletBalance)) {
      await this.prisma.wallet.upsert({
        where: { userId },
        create: { userId, balance: dto.walletBalance },
        update: { balance: dto.walletBalance },
      });
    }

    return updated;
  }

  async deleteUser(userId: string, currentAdminId?: string) {
    if (currentAdminId && userId === currentAdminId) {
      throw new BadRequestException("You cannot delete your own active admin account");
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");

    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true, id: userId };
  }

  // --- NOTIFICATIONS ---
  async broadcastNotification(dto: BroadcastNotificationDto) {
    if (dto.target === "WORKER" && dto.targetId) {
      const worker = await this.prisma.worker.findUnique({ where: { id: dto.targetId } });
      if (!worker) throw new NotFoundException("Worker not found");
      return this.prisma.notification.create({
        data: {
          workerId: worker.id,
          userId: worker.userId,
          title: dto.title,
          message: dto.message,
          type: "GENERAL",
        },
      });
    }

    if (dto.target === "ALL_CUSTOMERS") {
      const customers = await this.prisma.user.findMany({
        where: { role: Role.CUSTOMER },
        select: { id: true },
      });
      await this.prisma.notification.createMany({
        data: customers.map((c) => ({
          userId: c.id,
          title: dto.title,
          message: dto.message,
          type: "GENERAL",
        })),
      });
      return { sent: customers.length };
    }

    const workers = await this.prisma.worker.findMany({
      select: { id: true, userId: true },
    });
    await this.prisma.notification.createMany({
      data: workers.map((w) => ({
        workerId: w.id,
        userId: w.userId,
        title: dto.title,
        message: dto.message,
        type: "GENERAL",
      })),
    });
    return { sent: workers.length };
  }
}
