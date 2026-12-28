import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { AdminGuard } from "./admin.guard";
import { AdminService } from "./admin.service";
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

@ApiTags("Admin")
@Controller("admin")
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @ApiOperation({ summary: "Admin login" })
  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: AdminLoginDto) {
    return this.adminService.login(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("dashboard")
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  // --- WORKERS & KYC ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("workers")
  async getWorkers(
    @Query("search") search?: string,
    @Query("filter") filter?: string,
  ) {
    return this.adminService.getWorkers(search, filter);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("workers/:id/verify")
  async toggleWorkerVerify(
    @Param("id") id: string,
    @Body() dto: ToggleWorkerVerifyDto,
  ) {
    return this.adminService.toggleWorkerVerify(id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("kyc")
  async getKycDocuments(@Query("status") status?: string) {
    return this.adminService.getKycDocuments(status);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("kyc/:id")
  async reviewKyc(@Param("id") id: string, @Body() dto: ReviewKycDto) {
    return this.adminService.reviewKycDocument(id, dto);
  }

  // --- BOOKINGS ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("bookings")
  async getBookings(
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return this.adminService.getBookings(status, search);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("bookings/:id")
  async updateBooking(
    @Param("id") id: string,
    @Body() dto: UpdateBookingAdminDto,
  ) {
    return this.adminService.updateBooking(id, dto);
  }

  // --- PAYOUTS ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("payouts")
  async getPayouts(@Query("status") status?: string) {
    return this.adminService.getPayouts(status);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("payouts/:id")
  async reviewPayout(@Param("id") id: string, @Body() dto: ReviewPayoutDto) {
    return this.adminService.reviewPayout(id, dto);
  }

  // --- SERVICES ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("services")
  async getServices() {
    return this.adminService.getServices();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Post("services")
  async createService(@Body() dto: CreateServiceAdminDto) {
    return this.adminService.createService(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("services/:id")
  async updateService(
    @Param("id") id: string,
    @Body() dto: UpdateServiceAdminDto,
  ) {
    return this.adminService.updateService(id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Delete("services/:id")
  async deleteService(@Param("id") id: string) {
    return this.adminService.deleteService(id);
  }

  // --- SUPPORT & SOS ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("tickets")
  async getTickets(
    @Query("status") status?: string,
    @Query("priority") priority?: string,
  ) {
    return this.adminService.getTickets(status, priority);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("tickets/:id")
  async updateTicket(
    @Param("id") id: string,
    @Body() dto: UpdateTicketAdminDto,
  ) {
    return this.adminService.updateTicket(id, dto);
  }

  // --- CUSTOMERS & USER MANAGEMENT ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("customers")
  async getCustomers(@Query("search") search?: string) {
    return this.adminService.getCustomers(search);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Get("users")
  async getUsers(
    @Query("role") role?: string,
    @Query("search") search?: string,
  ) {
    return this.adminService.getUsers(role, search);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Post("users")
  async createUser(@Body() dto: CreateUserAdminDto) {
    return this.adminService.createUser(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Patch("users/:id")
  async updateUser(@Param("id") id: string, @Body() dto: UpdateUserAdminDto) {
    return this.adminService.updateUser(id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Delete("users/:id")
  async deleteUser(@Param("id") id: string, @Request() req: any) {
    return this.adminService.deleteUser(id, req.user?.userId);
  }

  // --- NOTIFICATIONS ---
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  @Post("notifications/broadcast")
  async broadcastNotification(@Body() dto: BroadcastNotificationDto) {
    return this.adminService.broadcastNotification(dto);
  }
}
