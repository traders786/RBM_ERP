import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RbacGuard } from '../common/guards/rbac.guard.js';
import { RequirePermissions } from '../common/decorators/auth.decorator.js';

@Injectable()
export class OperationsService {
  private s3: S3Client | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const endpoint = this.config.get<string>('S3_ENDPOINT');
    const accessKey = this.config.get<string>('S3_ACCESS_KEY');
    const secretKey = this.config.get<string>('S3_SECRET_KEY');
    if (endpoint && accessKey && secretKey) {
      this.s3 = new S3Client({
        endpoint,
        region: this.config.get<string>('S3_REGION') || 'ap-south-1',
        credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
        forcePathStyle: true,
      });
    }
  }

  async uploadFile(file: { originalname: string; buffer: Buffer; mimetype: string }): Promise<string> {
    if (!file) throw new BadRequestException('No file uploaded');
    const ext = path.extname(file.originalname) || '.png';
    const key = `uploads/${uuidv4()}${ext}`;

    if (this.s3) {
      const bucket = this.config.get<string>('S3_BUCKET') || 'rbm-wedding-palace';
      await this.s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      return `${this.config.get<string>('S3_ENDPOINT')}/${bucket}/${key}`;
    }

    const uploadsDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const filename = `${uuidv4()}${ext}`;
    fs.writeFileSync(path.join(uploadsDir, filename), file.buffer);
    return `/uploads/${filename}`;
  }

  // Decorations
  getDecorations() {
    return this.prisma.decoration.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  }

  createDecoration(data: {
    name: string;
    category: string;
    description?: string;
    imageUrl?: string;
    price: number;
    unit?: string;
    packageInclusion?: string;
    notes?: string;
  }) {
    return this.prisma.decoration.create({ data });
  }

  // Food & Menu
  getFoodCategories() {
    return this.prisma.foodCategory.findMany({
      include: { items: { orderBy: { name: 'asc' } } },
      orderBy: { sortOrder: 'asc' },
    });
  }

  createFoodItem(data: { categoryId: string; name: string; isVeg: boolean; description?: string; pricePerPlate?: number }) {
    return this.prisma.foodItem.create({ data });
  }

  saveEventMenu(data: {
    eventId: string;
    cateringVendor?: string;
    guestCount: number;
    buffetArrangements?: string;
    counterArrangements?: string;
    dietaryNotes?: string;
    selectedItemsJson: any;
  }) {
    return this.prisma.eventMenu.create({ data });
  }

  // Staff
  getStaff() {
    return this.prisma.staff.findMany({
      include: { assignments: { include: { booking: { select: { bookingNumber: true, eventName: true } } } } },
      orderBy: { fullName: 'asc' },
    });
  }

  async createStaff(data: { fullName: string; role: string; phone: string; dailyWage: number }) {
    const count = await this.prisma.staff.count();
    const staffCode = `STF-${String(count + 1).padStart(3, '0')}`;
    return this.prisma.staff.create({ data: { ...data, staffCode } });
  }

  assignStaff(data: { staffId: string; bookingId: string; workRole: string; shiftDate: string; labourPaid?: number }) {
    return this.prisma.staffAssignment.create({
      data: {
        staffId: data.staffId,
        bookingId: data.bookingId,
        workRole: data.workRole,
        shiftDate: new Date(data.shiftDate),
        labourPaid: data.labourPaid ?? 0,
      },
    });
  }

  markAttendance(assignmentId: string, attended: boolean, labourPaid?: number) {
    return this.prisma.staffAssignment.update({
      where: { id: assignmentId },
      data: { attended, ...(labourPaid !== undefined ? { labourPaid } : {}) },
    });
  }

  // Inventory
  getInventory() {
    return this.prisma.inventory.findMany({
      include: { allocations: { include: { booking: { select: { bookingNumber: true, eventName: true } } } } },
      orderBy: { name: 'asc' },
    });
  }

  async createInventoryItem(data: { name: string; category: string; totalQty: number; condition?: string }) {
    const count = await this.prisma.inventory.count();
    const itemCode = `INV-${String(count + 1).padStart(3, '0')}`;
    return this.prisma.inventory.create({
      data: { ...data, itemCode, availableQty: data.totalQty },
    });
  }

  async allocateInventory(data: { inventoryId: string; bookingId: string; quantity: number; notes?: string }) {
    const item = await this.prisma.inventory.findUnique({ where: { id: data.inventoryId } });
    if (!item) throw new NotFoundException('Inventory item not found');
    if (item.availableQty < data.quantity) {
      throw new BadRequestException(`Only ${item.availableQty} units available`);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.inventory.update({
        where: { id: item.id },
        data: { availableQty: item.availableQty - data.quantity },
      });
      return tx.inventoryAllocation.create({ data });
    });
  }

  async returnInventory(allocationId: string, returnedQty: number) {
    const alloc = await this.prisma.inventoryAllocation.findUnique({ where: { id: allocationId } });
    if (!alloc) throw new NotFoundException('Allocation not found');
    return this.prisma.$transaction(async (tx) => {
      await tx.inventory.update({
        where: { id: alloc.inventoryId },
        data: { availableQty: { increment: returnedQty } },
      });
      return tx.inventoryAllocation.update({
        where: { id: allocationId },
        data: { returnedQty, returnedAt: new Date() },
      });
    });
  }

  // Event Checklists
  toggleChecklist(checklistId: string, isCompleted: boolean, completedBy: string) {
    return this.prisma.eventChecklist.update({
      where: { id: checklistId },
      data: {
        isCompleted,
        completedBy: isCompleted ? completedBy : null,
        completedAt: isCompleted ? new Date() : null,
      },
    });
  }
}

@Controller('operations')
@UseGuards(JwtAuthGuard, RbacGuard)
export class OperationsController {
  constructor(private readonly ops: OperationsService) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async upload(@UploadedFile() file: { originalname: string; buffer: Buffer; mimetype: string }) {
    const url = await this.ops.uploadFile(file);
    return { url };
  }

  @Get('decorations')
  decorations() {
    return this.ops.getDecorations();
  }

  @Post('decorations')
  @RequirePermissions('decoration.manage')
  createDecoration(@Body() body: any) {
    return this.ops.createDecoration(body);
  }

  @Get('food/categories')
  foodCategories() {
    return this.ops.getFoodCategories();
  }

  @Post('food/items')
  @RequirePermissions('food.manage')
  createFoodItem(@Body() body: any) {
    return this.ops.createFoodItem(body);
  }

  @Post('food/event-menus')
  @RequirePermissions('bookings.update')
  saveEventMenu(@Body() body: any) {
    return this.ops.saveEventMenu(body);
  }

  @Get('staff')
  staff() {
    return this.ops.getStaff();
  }

  @Post('staff')
  @RequirePermissions('staff.manage')
  createStaff(@Body() body: any) {
    return this.ops.createStaff(body);
  }

  @Post('staff/assign')
  @RequirePermissions('staff.manage')
  assignStaff(@Body() body: any) {
    return this.ops.assignStaff(body);
  }

  @Patch('staff/assignments/:id')
  @RequirePermissions('staff.manage')
  markAttendance(@Param('id') id: string, @Body() body: { attended: boolean; labourPaid?: number }) {
    return this.ops.markAttendance(id, body.attended, body.labourPaid);
  }

  @Get('inventory')
  inventory() {
    return this.ops.getInventory();
  }

  @Post('inventory')
  @RequirePermissions('inventory.manage')
  createInventory(@Body() body: any) {
    return this.ops.createInventoryItem(body);
  }

  @Post('inventory/allocate')
  @RequirePermissions('inventory.manage')
  allocateInventory(@Body() body: any) {
    return this.ops.allocateInventory(body);
  }

  @Post('inventory/allocations/:id/return')
  @RequirePermissions('inventory.manage')
  returnInventory(@Param('id') id: string, @Body() body: { returnedQty: number }) {
    return this.ops.returnInventory(id, body.returnedQty);
  }

  @Patch('checklists/:id')
  @RequirePermissions('bookings.update')
  toggleChecklist(@Param('id') id: string, @Body() body: { isCompleted: boolean; completedBy: string }) {
    return this.ops.toggleChecklist(id, body.isCompleted, body.completedBy);
  }
}

@Module({
  providers: [OperationsService],
  controllers: [OperationsController],
  exports: [OperationsService],
})
export class OperationsModule {}
