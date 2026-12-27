import { PrismaClient, Prisma } from '../../src/generated/prisma/client';

const SUPER_ADMINS: Prisma.UserCreateManyInput[] = [
  {
    email: 'admin@bootcamp-starter.local',
    name: 'Super Admin',
  },
  // Add more super admins as needed
];

// Org admins - these will be linked to organizations in seedOrganizations.ts
// The order here matches the order in seedOrganizations.ts
const ORG_ADMINS: Prisma.UserCreateManyInput[] = [
  {
    email: 'admin@techcorp.example.com',
    name: 'Sarah Chen',
  },
  {
    email: 'admin@greenenergy.example.com',
    name: 'Michael Green',
  },
  {
    email: 'admin@healthfirst.example.com',
    name: 'Dr. Emily Watson',
  },
  {
    email: 'admin@urbanconstruction.example.com',
    name: 'Robert Martinez',
  },
  {
    email: 'admin@fraudulent.example.com',
    name: 'John Suspicious',
  },
  {
    email: 'admin@datasync.example.com',
    name: 'Anna Data',
  },
];

// Members and coaches, linked to the organization owned by `adminEmail`
const MEMBERS: {
  email: string;
  name: string;
  role: 'MEMBER' | 'COACH';
  adminEmail: string;
}[] = [
  {
    email: 'member@techcorp.example.com',
    name: 'Maya Member',
    role: 'MEMBER',
    adminEmail: 'admin@techcorp.example.com',
  },
  {
    email: 'coach@techcorp.example.com',
    name: 'Carlos Coach',
    role: 'COACH',
    adminEmail: 'admin@techcorp.example.com',
  },
];

export async function seedSuperAdmins(prisma: PrismaClient) {
  console.log('Seeding super admins...');

  await prisma.user.createMany({
    data: SUPER_ADMINS.map((admin) => ({
      ...admin,
      isConfirmed: true,
      role: 'SUPER_ADMIN',
    })),
    skipDuplicates: true, // Safe to re-run
  });

  console.log(
    `Super admins: ${SUPER_ADMINS.map((u) => u.email).join(', ')} seeded.`,
  );
}

export async function seedOrgAdmins(prisma: PrismaClient) {
  console.log('Seeding org admins...');

  await prisma.user.createMany({
    data: ORG_ADMINS.map((admin) => ({
      ...admin,
      isConfirmed: true,
      role: 'ORG_ADMIN',
    })),
    skipDuplicates: true, // Safe to re-run
  });

  console.log(
    `Org admins: ${ORG_ADMINS.map((u) => u.email).join(', ')} seeded.`,
  );
}

export async function seedMembers(prisma: PrismaClient) {
  console.log('Seeding members and coaches...');

  for (const { adminEmail, ...member } of MEMBERS) {
    const organization = await prisma.organization.findFirstOrThrow({
      where: { createdBy: { email: adminEmail } },
    });

    const seeded = await prisma.user.upsert({
      where: { email: member.email },
      update: {},
      create: {
        ...member,
        isConfirmed: true,
        organizationId: organization.id,
      },
    });
    await prisma.organizationMembership.upsert({
      where: {
        userId_organizationId: {
          userId: seeded.id,
          organizationId: organization.id,
        },
      },
      update: {},
      create: {
        userId: seeded.id,
        organizationId: organization.id,
        role: member.role,
        status: 'ACTIVE',
      },
    });
  }

  console.log(
    `Members and coaches: ${MEMBERS.map((u) => u.email).join(', ')} seeded.`,
  );
}
