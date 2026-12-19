import { PrismaClient, RoleCode, VenueSectionCode, PackageCode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding RBM Wedding Palace ERP database...');

  // 1. Roles
  const rolesData: { code: RoleCode; name: string; description: string }[] = [
    {
      code: RoleCode.SUPER_ADMIN,
      name: 'Super Admin',
      description: 'Complete control over pricing, packages, users, permissions, financial settings, and backups.',
    },
    {
      code: RoleCode.ADMIN,
      name: 'Admin',
      description: 'Operational management access across bookings, customers, staff, inventory, and reports.',
    },
    {
      code: RoleCode.RECEPTIONIST,
      name: 'Receptionist',
      description: 'Daily front-desk operations: enquiries, quotations, bookings, payments, receipts, and room/flat allocation.',
    },
  ];

  const roleMap: Record<string, string> = {};
  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: r,
    });
    roleMap[r.code] = role.id;
  }

  // 2. Permissions
  const permissionsList = [
    { code: 'users.manage', module: 'USERS', description: 'Create, edit, and deactivate users' },
    { code: 'roles.manage', module: 'USERS', description: 'Manage roles and permission matrix' },
    { code: 'packages.view', module: 'PACKAGES', description: 'View wedding packages' },
    { code: 'packages.manage', module: 'PACKAGES', description: 'Edit package prices, inclusions, and exclusions' },
    { code: 'pricing.view', module: 'PRICING', description: 'View pricing catalogue' },
    { code: 'pricing.manage', module: 'PRICING', description: 'Add, edit, and deactivate pricing catalogue items' },
    { code: 'discounts.approve', module: 'QUOTATIONS', description: 'Approve special discounts on quotations/bookings' },
    { code: 'customers.view', module: 'CRM', description: 'View customers and CRM history' },
    { code: 'customers.manage', module: 'CRM', description: 'Create, update, and merge customers' },
    { code: 'bookings.view', module: 'BOOKINGS', description: 'View bookings and availability calendar' },
    { code: 'bookings.create', module: 'BOOKINGS', description: 'Create enquiries, quotations, and bookings' },
    { code: 'bookings.update', module: 'BOOKINGS', description: 'Update operational booking status' },
    { code: 'bookings.cancel', module: 'BOOKINGS', description: 'Approve booking cancellations' },
    { code: 'bookings.delete', module: 'BOOKINGS', description: 'Permanently delete bookings' },
    { code: 'payments.view', module: 'PAYMENTS', description: 'View payments and ledgers' },
    { code: 'payments.record', module: 'PAYMENTS', description: 'Record advance and partial payments' },
    { code: 'payments.refund', module: 'PAYMENTS', description: 'Approve and record refunds' },
    { code: 'rooms.manage', module: 'ACCOMMODATION', description: 'Manage rooms, flats, and allocations' },
    { code: 'decoration.manage', module: 'OPERATIONS', description: 'Manage decoration catalogue and checklists' },
    { code: 'food.manage', module: 'OPERATIONS', description: 'Manage food categories, items, and event menus' },
    { code: 'staff.manage', module: 'OPERATIONS', description: 'Manage staff, attendance, and labour payments' },
    { code: 'inventory.manage', module: 'OPERATIONS', description: 'Manage inventory and event allocations' },
    { code: 'reports.view', module: 'REPORTS', description: 'View financial reports and analytics' },
    { code: 'audit.view', module: 'SYSTEM', description: 'Access audit logs and login history' },
    { code: 'settings.manage', module: 'SYSTEM', description: 'Configure GST, rates, and system settings' },
    { code: 'whatsapp.send', module: 'WHATSAPP', description: 'Send WhatsApp notifications and templates' },
  ];

  const permMap: Record<string, string> = {};
  for (const p of permissionsList) {
    const perm = await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, description: p.description },
      create: p,
    });
    permMap[p.code] = perm.id;
  }

  const adminPermissions = [
    'packages.view', 'packages.manage', 'pricing.view', 'pricing.manage', 'discounts.approve',
    'customers.view', 'customers.manage', 'bookings.view', 'bookings.create', 'bookings.update',
    'bookings.cancel', 'payments.view', 'payments.record', 'rooms.manage', 'decoration.manage',
    'food.manage', 'staff.manage', 'inventory.manage', 'reports.view', 'whatsapp.send',
  ];

  const receptionistPermissions = [
    'packages.view', 'pricing.view', 'customers.view', 'customers.manage',
    'bookings.view', 'bookings.create', 'bookings.update', 'payments.view',
    'payments.record', 'rooms.manage', 'whatsapp.send',
  ];

  for (const p of permissionsList) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: roleMap[RoleCode.SUPER_ADMIN], permissionId: permMap[p.code] } },
      update: { granted: true },
      create: { roleId: roleMap[RoleCode.SUPER_ADMIN], permissionId: permMap[p.code], granted: true },
    });

    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: roleMap[RoleCode.ADMIN], permissionId: permMap[p.code] } },
      update: { granted: adminPermissions.includes(p.code) },
      create: { roleId: roleMap[RoleCode.ADMIN], permissionId: permMap[p.code], granted: adminPermissions.includes(p.code) },
    });

    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: roleMap[RoleCode.RECEPTIONIST], permissionId: permMap[p.code] } },
      update: { granted: receptionistPermissions.includes(p.code) },
      create: { roleId: roleMap[RoleCode.RECEPTIONIST], permissionId: permMap[p.code], granted: receptionistPermissions.includes(p.code) },
    });
  }

  // 3. Development Seed Accounts
  const usersData = [
    {
      email: 'superadmin@rbmpalace.com',
      username: 'superadmin',
      fullName: 'RBM Super Administrator',
      phone: '+91-9876543201',
      passwordHash: await bcrypt.hash('RbmSuper@2026!', 12),
      roleId: roleMap[RoleCode.SUPER_ADMIN],
    },
    {
      email: 'admin@rbmpalace.com',
      username: 'admin',
      fullName: 'RBM Operations Admin',
      phone: '+91-9876543202',
      passwordHash: await bcrypt.hash('RbmAdmin@2026!', 12),
      roleId: roleMap[RoleCode.ADMIN],
    },
    {
      email: 'reception@rbmpalace.com',
      username: 'receptionist',
      fullName: 'RBM Front Desk Receptionist',
      phone: '+91-9876543203',
      passwordHash: await bcrypt.hash('RbmReception@2026!', 12),
      roleId: roleMap[RoleCode.RECEPTIONIST],
    },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, roleId: u.roleId },
      create: u,
    });
  }

  // 4. Five Venue Sections
  const sectionsData = [
    {
      code: VenueSectionCode.UPPER_BANQUET_HALL,
      name: 'Upper Banquet Hall',
      floor: 'Upper Floor',
      capacity: 800,
      description: 'Main air-conditioned wedding and reception hall with stage, VIP sofa arrangements, ceiling and flower decor.',
    },
    {
      code: VenueSectionCode.BASEMENT_DINING,
      name: 'Basement – Fooding & Dining Area',
      floor: 'Basement',
      capacity: 600,
      description: 'Dedicated buffet arrangements, dining tables and chairs, food counters, kitchen access, and store room.',
    },
    {
      code: VenueSectionCode.STAGE_OUTDOOR,
      name: 'Stage & Outdoor Area',
      floor: 'Ground & Lawn',
      capacity: 1200,
      description: 'Main wedding stage, Jaimala stage, pandal, garden-side decoration, parking, LED lighting, selfie point, and generator.',
    },
    {
      code: VenueSectionCode.MIDDLE_FLOOR_ROOMS,
      name: 'Middle-Floor Rooms',
      floor: 'Middle Floor',
      capacity: 10,
      description: '10 Deluxe Guest Rooms (5 rooms included in every wedding package; additional rooms chargeable).',
    },
    {
      code: VenueSectionCode.UPPER_FLOOR_FLATS,
      name: 'Upper-Floor 2BHK Flats',
      floor: 'Upper Floor',
      capacity: 4,
      description: '4 spacious 2BHK family flats, separately chargeable at ₹6,000 per flat.',
    },
  ];

  const sectionMap: Record<string, string> = {};
  for (const s of sectionsData) {
    const sec = await prisma.venueSection.upsert({
      where: { code: s.code },
      update: { name: s.name, floor: s.floor, capacity: s.capacity, description: s.description },
      create: s,
    });
    sectionMap[s.code] = sec.id;
  }

  // 5. Facilities
  const facilitiesData = [
    { code: 'FAC-HALL-SEATING', name: 'Banquet Hall Seating & VIP Sofas', venueSectionId: sectionMap[VenueSectionCode.UPPER_BANQUET_HALL], category: 'HALL', isComplimentary: false },
    { code: 'FAC-HALL-CEILING', name: 'Ceiling & Chandelier Lighting', venueSectionId: sectionMap[VenueSectionCode.UPPER_BANQUET_HALL], category: 'LIGHTING', isComplimentary: false },
    { code: 'FAC-BASEMENT-BUFFET', name: 'Buffet & Dining Tables Setup', venueSectionId: sectionMap[VenueSectionCode.BASEMENT_DINING], category: 'DINING', isComplimentary: true },
    { code: 'FAC-KITCHEN-STORE', name: 'Kitchen & Store Room Access', venueSectionId: sectionMap[VenueSectionCode.BASEMENT_DINING], category: 'KITCHEN', isComplimentary: true },
    { code: 'FAC-OUTDOOR-JAIMALA', name: 'Main Wedding & Jaimala Stage', venueSectionId: sectionMap[VenueSectionCode.STAGE_OUTDOOR], category: 'STAGE', isComplimentary: false },
    { code: 'FAC-OUTDOOR-PARKING', name: 'Dedicated Outdoor Parking', venueSectionId: sectionMap[VenueSectionCode.STAGE_OUTDOOR], category: 'UTILITY', isComplimentary: true },
    { code: 'FAC-OUTDOOR-GEN', name: 'Backup Generator Arrangement', venueSectionId: sectionMap[VenueSectionCode.STAGE_OUTDOOR], category: 'UTILITY', isComplimentary: false },
  ];

  for (const f of facilitiesData) {
    await prisma.facility.upsert({
      where: { code: f.code },
      update: f,
      create: f,
    });
  }

  // 6. Three Predefined Wedding Packages
  const pkgEssential = await prisma.package.upsert({
    where: { code: PackageCode.RBM_ESSENTIAL },
    update: {},
    create: {
      code: PackageCode.RBM_ESSENTIAL,
      name: 'RBM Essential',
      tagline: 'Classic Ground & Basement Celebration',
      description: 'Entry-level wedding package with basement dining, ground-floor facilities, basic stage, and 5 guest rooms.',
      basePrice: 120000,
      includedRoomsCount: 5,
      includesUpperHall: false,
      displayOrder: 1,
      inclusions: {
        create: [
          { title: 'Basement fooding and dining area', category: 'DINING', sortOrder: 1 },
          { title: 'Ground-floor facilities', category: 'VENUE', sortOrder: 2 },
          { title: 'Basic stage facilities', category: 'STAGE', sortOrder: 3 },
          { title: 'Standard venue facilities', category: 'VENUE', sortOrder: 4 },
          { title: 'Kitchen and store room access', category: 'KITCHEN', sortOrder: 5 },
          { title: 'Basic furniture and dining arrangements', category: 'DINING', sortOrder: 6 },
          { title: 'Five (5) middle-floor guest rooms included', category: 'ACCOMMODATION', sortOrder: 7 },
        ],
      },
      exclusions: {
        create: [
          { title: 'Upper Banquet Hall (Excluded)', sortOrder: 1 },
          { title: 'Premium decoration', sortOrder: 2 },
          { title: 'Additional premium lighting', sortOrder: 3 },
          { title: 'Optional outdoor decoration services', sortOrder: 4 },
          { title: 'Upper-floor 2BHK Flats (Chargeable @ ₹6,000/flat)', sortOrder: 5 },
        ],
      },
    },
  });

  const pkgRoyal = await prisma.package.upsert({
    where: { code: PackageCode.RBM_ROYAL_CELEBRATION },
    update: {},
    create: {
      code: PackageCode.RBM_ROYAL_CELEBRATION,
      name: 'RBM Royal Celebration',
      tagline: 'Enhanced Lawn, Stage & Dining Experience',
      description: 'Mid-tier celebration package with enhanced stage, lighting, flower decor, carpeting, canopy, and 5 guest rooms. Upper Banquet Hall is NOT included.',
      basePrice: 185000,
      includedRoomsCount: 5,
      includesUpperHall: false,
      displayOrder: 2,
      inclusions: {
        create: [
          { title: 'Basement dining facilities with enhanced presentation', category: 'DINING', sortOrder: 1 },
          { title: 'Middle & ground-floor facilities', category: 'VENUE', sortOrder: 2 },
          { title: 'Five (5) middle-floor guest rooms included', category: 'ACCOMMODATION', sortOrder: 3 },
          { title: 'Enhanced stage decoration', category: 'STAGE', sortOrder: 4 },
          { title: 'Enhanced lighting & selected flower decoration', category: 'DECORATION', sortOrder: 5 },
          { title: 'Passage decoration & ground carpeting', category: 'DECORATION', sortOrder: 6 },
          { title: 'Selected canopy and outdoor decoration', category: 'DECORATION', sortOrder: 7 },
        ],
      },
      exclusions: {
        create: [
          { title: 'Upper Banquet Hall (Strictly NOT Included)', sortOrder: 1 },
          { title: 'Upper-floor 2BHK Flats (Chargeable @ ₹6,000/flat)', sortOrder: 2 },
          { title: 'Catering & food items', sortOrder: 3 },
        ],
      },
    },
  });

  const pkgGrand = await prisma.package.upsert({
    where: { code: PackageCode.RBM_GRAND_ROYALE },
    update: {},
    create: {
      code: PackageCode.RBM_GRAND_ROYALE,
      name: 'RBM Grand Royale',
      tagline: 'Complete Full-Property Luxury Wedding',
      description: 'Premium full-property package including the Upper Banquet Hall, Basement dining, Ground & Outdoor decor, Jaimala, VIP seating, Selfie point, and 5 guest rooms.',
      basePrice: 275000,
      includedRoomsCount: 5,
      includesUpperHall: true,
      displayOrder: 3,
      inclusions: {
        create: [
          { title: 'Upper Banquet Hall (Full Access)', category: 'VENUE', sortOrder: 1 },
          { title: 'Basement dining area with premium arrangements', category: 'DINING', sortOrder: 2 },
          { title: 'Ground-floor & full outdoor facilities', category: 'VENUE', sortOrder: 3 },
          { title: 'Stage & Jaimala decoration with premium flowers', category: 'STAGE', sortOrder: 4 },
          { title: 'Full lighting arrangements & canopy decoration', category: 'LIGHTING', sortOrder: 5 },
          { title: 'Passage decoration, VIP sofa & centre table arrangements', category: 'DECORATION', sortOrder: 6 },
          { title: 'Selfie point & outdoor decoration', category: 'DECORATION', sortOrder: 7 },
          { title: 'Five (5) middle-floor guest rooms included', category: 'ACCOMMODATION', sortOrder: 8 },
        ],
      },
      exclusions: {
        create: [
          { title: 'Upper-floor 2BHK Flats (Separately chargeable @ ₹6,000/flat)', sortOrder: 1 },
          { title: 'Food & catering menu items (unless separately contracted)', sortOrder: 2 },
          { title: 'Generator diesel consumption beyond base limit', sortOrder: 3 },
        ],
      },
    },
  });

  // 7. Fixed Pricing Catalogue (13 supplied items + operational services)
  const catalogueItems = [
    { code: 'CAT-PANDAL-GARDEN', serviceName: 'Pandal Garden Side', category: 'DECORATION', price: 18000, unit: 'per event', description: 'Garden-side pandal setup and draping' },
    { code: 'CAT-GARDEN-SOFA', serviceName: 'Garden Side Sofa Set', category: 'FURNITURE', price: 15000, unit: 'per set', description: 'Lounge sofa seating for garden area' },
    { code: 'CAT-MANDAP', serviceName: 'Mandap', category: 'STAGE', price: 10000, unit: 'per event', description: 'Traditional decorated wedding mandap' },
    { code: 'CAT-PARKING-WALL', serviceName: 'Parking Area Walling and Lighting', category: 'LIGHTING', price: 15000, unit: 'per event', description: 'Perimeter walling and illumination for parking zone' },
    { code: 'CAT-GROUND-CARPET', serviceName: 'Ground Carpeting', category: 'DECORATION', price: 10000, unit: 'per event', description: 'Full ground-floor & lawn carpeting' },
    { code: 'CAT-TRASH-GATE', serviceName: 'Trash Gate with Flower Ceiling Passage Decoration', category: 'DECORATION', price: 22000, unit: 'per event', description: 'Grand entrance gate with floral ceiling passage' },
    { code: 'CAT-HALF-ROUND-GATE', serviceName: 'Half Round Gate – 2 Pieces', category: 'DECORATION', price: 8000, unit: 'per pair', description: 'Two decorative half-round entrance arches' },
    { code: 'CAT-HT-CEILING', serviceName: 'HT Ceiling Decoration – 30 Feet Long', category: 'DECORATION', price: 12000, unit: 'per event', description: '30 ft high-top ceiling drape and floral decor' },
    { code: 'CAT-FLOWER-CANOPY', serviceName: 'Flower Canopy with VIP Sofa and Centre Table', category: 'DECORATION', price: 24000, unit: 'per set', description: 'Floral canopy with VIP sofa and centre table arrangement' },
    { code: 'CAT-CHAND-LIGHTS', serviceName: 'Chand Lights with Flower Pot', category: 'LIGHTING', price: 12000, unit: 'per event', description: 'Decorative chand chandeliers with floral pots' },
    { code: 'CAT-TOWER-JHUMAR', serviceName: 'Tower Rice Light Jhumar Design', category: 'LIGHTING', price: 15000, unit: 'per event', description: 'Tower rice-light jhumar installation' },
    { code: 'CAT-LED-BUFFET', serviceName: 'LED Buffet Counter and Buffet Set', category: 'CATERING_SETUP', price: 120000, unit: 'per event', description: 'Complete illuminated LED buffet counter and chafing set' },
    { code: 'CAT-2BHK-FLAT', serviceName: 'Upper-floor 2BHK Flat', category: 'ACCOMMODATION', price: 6000, unit: 'per flat', description: 'Spacious 2BHK upper-floor family flat (separately chargeable)' },
    { code: 'CAT-EXTRA-ROOM', serviceName: 'Additional Guest Room (Middle Floor)', category: 'ACCOMMODATION', price: 2500, unit: 'per room', description: 'Additional AC guest room beyond the 5 included rooms' },
    { code: 'CAT-GENERATOR', serviceName: 'Silent Generator Rental', category: 'UTILITY', price: 8000, unit: 'per event', description: 'High-capacity backup generator rental' },
    { code: 'CAT-DIESEL', serviceName: 'Generator Diesel', category: 'UTILITY', price: 105, unit: 'per litre', description: 'Actual diesel consumption charge' },
    { code: 'CAT-LABOUR', serviceName: 'Additional Event Labour', category: 'LABOUR', price: 600, unit: 'per person', description: 'Helper / service staff per shift' },
    { code: 'CAT-EXTRA-HOUR', serviceName: 'Extra Venue Hours', category: 'UTILITY', price: 3000, unit: 'per hour', description: 'Extended venue usage beyond scheduled end time' },
    { code: 'CAT-SOUND-DJ', serviceName: 'Sound System & DJ Console', category: 'AUDIO_VISUAL', price: 12000, unit: 'per event', description: 'Professional sound and acoustic setup' },
    { code: 'CAT-LED-SCREEN', serviceName: 'LED Wall Screen', category: 'AUDIO_VISUAL', price: 18000, unit: 'per event', description: 'High-definition event LED backdrop wall' },
  ];

  for (const item of catalogueItems) {
    await prisma.pricingCatalogue.upsert({
      where: { code: item.code },
      update: { serviceName: item.serviceName, category: item.category, price: item.price, unit: item.unit, description: item.description },
      create: item,
    });
  }

  // 8. 10 Middle-Floor Rooms & 4 Upper-Floor 2BHK Flats
  for (let i = 101; i <= 110; i++) {
    await prisma.room.upsert({
      where: { roomNumber: String(i) },
      update: {},
      create: {
        roomNumber: String(i),
        floor: 'Middle Floor',
        roomType: i <= 105 ? 'Deluxe AC Room' : 'Executive AC Room',
        isAc: true,
        baseRate: 2500,
      },
    });
  }

  for (let i = 1; i <= 4; i++) {
    await prisma.flat.upsert({
      where: { flatNumber: `2BHK-${200 + i}` },
      update: {},
      create: {
        flatNumber: `2BHK-${200 + i}`,
        floor: 'Upper Floor',
        config: '2BHK',
        flatRate: 6000,
      },
    });
  }

  // 9. Sample Decorations across categories
  const existingDecorCount = await prisma.decoration.count();
  if (existingDecorCount === 0) {
    await prisma.decoration.createMany({
      data: [
        { name: 'Royal Floral Stage Setup', category: 'Stage Decoration', price: 25000, unit: 'per event', description: 'Fresh marigold & orchid backdrop with draped stage' },
        { name: 'Jaimala Revolving Stage', category: 'Stage Decoration', price: 18000, unit: 'per event', description: 'Elevated revolving Jaimala platform with cold pyro support' },
        { name: 'Trash Gate Flower Tunnel', category: 'Entrance Decoration', price: 22000, unit: 'per event', description: 'Floral entrance gate with overhead ceiling flowers' },
        { name: 'Garden Pandal & Draping', category: 'Pandal Decoration', price: 18000, unit: 'per event', description: 'Waterproof garden pandal with ivory-emerald drapes' },
        { name: 'VIP Canopy & Sofa Lounge', category: 'Canopy', price: 24000, unit: 'per set', description: 'Flower canopy with VIP sofa and centre table' },
        { name: '3D Floral Selfie Point', category: 'Selfie Point', price: 9000, unit: 'per event', description: 'Custom neon-lit couple name selfie booth' },
      ],
    });
  }

  // 10. Food Categories & Sample Items
  const vegCat = await prisma.foodCategory.upsert({
    where: { name: 'Main Course (Veg)' },
    update: {},
    create: { name: 'Main Course (Veg)', description: 'Traditional North Indian & Jharkhand vegetarian dishes', sortOrder: 1 },
  });
  const starterCat = await prisma.foodCategory.upsert({
    where: { name: 'Starters & Chaat' },
    update: {},
    create: { name: 'Starters & Chaat', description: 'Welcome snacks, chaat counters, and tandoori starters', sortOrder: 2 },
  });
  const dessertCat = await prisma.foodCategory.upsert({
    where: { name: 'Desserts & Beverages' },
    update: {},
    create: { name: 'Desserts & Beverages', description: 'Traditional Indian sweets, ice creams, and mocktails', sortOrder: 3 },
  });

  if ((await prisma.foodItem.count()) === 0) {
    await prisma.foodItem.createMany({
      data: [
        { categoryId: vegCat.id, name: 'Paneer Butter Masala', isVeg: true, pricePerPlate: 180 },
        { categoryId: vegCat.id, name: 'Dal Makhani', isVeg: true, pricePerPlate: 140 },
        { categoryId: starterCat.id, name: 'Paneer Tikka & Banarasi Chaat', isVeg: true, pricePerPlate: 150 },
        { categoryId: dessertCat.id, name: 'Hot Gulab Jamun & Rabri', isVeg: true, pricePerPlate: 90 },
      ],
    });
  }

  // 11. Staff & Inventory
  if ((await prisma.staff.count()) === 0) {
    await prisma.staff.createMany({
      data: [
        { staffCode: 'STF-001', fullName: 'Rajesh Kumar', role: 'Banquet Manager', phone: '+91-9800000001', dailyWage: 1200 },
        { staffCode: 'STF-002', fullName: 'Vikash Mahto', role: 'Electrical & Lighting Tech', phone: '+91-9800000002', dailyWage: 800 },
        { staffCode: 'STF-003', fullName: 'Suresh Yadav', role: 'Head Housekeeping', phone: '+91-9800000003', dailyWage: 650 },
      ],
    });
  }

  if ((await prisma.inventory.count()) === 0) {
    await prisma.inventory.createMany({
      data: [
        { itemCode: 'INV-CHR-01', name: 'Banquet Banquet Chairs (Gold)', category: 'Chairs', totalQty: 600, availableQty: 600 },
        { itemCode: 'INV-TBL-01', name: 'Round Dining Tables', category: 'Tables', totalQty: 75, availableQty: 75 },
        { itemCode: 'INV-SOFA-01', name: 'VIP Velvet Sofas', category: 'VIP Sofas', totalQty: 20, availableQty: 20 },
        { itemCode: 'INV-GEN-01', name: '125 KVA Silent Generator', category: 'Generator', totalQty: 2, availableQty: 2 },
        { itemCode: 'INV-BUF-01', name: 'LED Buffet Counters', category: 'Buffet Counters', totalQty: 12, availableQty: 12 },
      ],
    });
  }

  // 12. System Settings
  const settings = [
    { key: 'venue_name', value: 'RBM Wedding Palace', valueType: 'STRING', description: 'Official property name' },
    { key: 'venue_address', value: 'Dhanbad, Jharkhand, India', valueType: 'STRING', description: 'Property address for documents' },
    { key: 'venue_phone', value: '+91-98765-43210', valueType: 'STRING', description: 'Official contact number' },
    { key: 'flat_rate', value: '6000', valueType: 'NUMBER', description: 'Default per-flat rate for Upper-floor 2BHK Flats (INR)' },
    { key: 'additional_room_rate', value: '2500', valueType: 'NUMBER', description: 'Default per-room rate beyond 5 included rooms (INR)' },
    { key: 'included_rooms_per_package', value: '5', valueType: 'NUMBER', description: 'Number of rooms included in every wedding package' },
    { key: 'gst_enabled', value: 'true', valueType: 'BOOLEAN', description: 'Whether GST is applied to quotations & invoices' },
    { key: 'gst_percent', value: '18', valueType: 'NUMBER', description: 'Applicable GST percentage' },
  ];

  for (const s of settings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  console.log('Seed completed successfully:', {
    packages: [pkgEssential.code, pkgRoyal.code, pkgGrand.code],
  });
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
