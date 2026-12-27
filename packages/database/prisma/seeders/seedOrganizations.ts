import { PrismaClient } from '../../src/generated/prisma/client';
import { createDefaultLifeAreas } from '../../src/life-areas';

/** "Green Energy Partners" → "green-energy-partners" */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface OrganizationSeed {
  name: string;
  description: string;
  website: string | null;
  status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED' | 'INACTIVE';
  createdAt: Date;
  approvedAt?: Date;
  adminEmail: string; // Email of the org admin who created this org
}

// Sample organizations with varied statuses
const ORGANIZATIONS: OrganizationSeed[] = [
  {
    name: 'TechCorp Wellbeing Program',
    description:
      'Employee wellbeing program at TechCorp, an enterprise software company.',
    website: 'https://techcorp.example.com',
    status: 'ACTIVE',
    createdAt: new Date('2025-10-15'),
    approvedAt: new Date('2025-10-18'),
    adminEmail: 'admin@techcorp.example.com',
  },
  {
    name: 'Green Energy Partners',
    description:
      'Sustainable energy consulting firm focused on renewable energy solutions for businesses.',
    website: 'https://greenenergy.example.com',
    status: 'ACTIVE',
    createdAt: new Date('2025-11-01'),
    approvedAt: new Date('2025-11-03'),
    adminEmail: 'admin@greenenergy.example.com',
  },
  {
    name: 'HealthFirst Medical Group',
    description:
      'Healthcare management organization operating multiple clinics and medical facilities.',
    website: 'https://healthfirst.example.com',
    status: 'PENDING',
    createdAt: new Date('2026-01-20'),
    adminEmail: 'admin@healthfirst.example.com',
  },
  {
    name: 'Urban Construction Ltd',
    description:
      'Commercial and residential construction company with projects across the region.',
    website: 'https://urbanconstruction.example.com',
    status: 'PENDING',
    createdAt: new Date('2026-01-28'),
    adminEmail: 'admin@urbanconstruction.example.com',
  },
  {
    name: 'Fraudulent Enterprises Inc',
    description:
      'Application rejected due to suspicious business practices and unverifiable information.',
    website: null,
    status: 'REJECTED',
    createdAt: new Date('2025-12-10'),
    adminEmail: 'admin@fraudulent.example.com',
  },
  {
    name: 'DataSync Analytics',
    description:
      'Business intelligence and data analytics firm helping companies make data-driven decisions.',
    website: 'https://datasync.example.com',
    status: 'SUSPENDED',
    createdAt: new Date('2025-09-05'),
    approvedAt: new Date('2025-09-08'),
    adminEmail: 'admin@datasync.example.com',
  },
];

export async function seedOrganizations(prisma: PrismaClient) {
  console.log('Seeding organizations...');

  // Get the super admin who will approve organizations
  const superAdmin = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN' },
  });

  if (!superAdmin) {
    throw new Error('No super admin found. Seed super admins first.');
  }

  // Create organizations, linking each to its specific org admin by email
  for (const org of ORGANIZATIONS) {
    // Find the org admin by email
    const orgAdmin = await prisma.user.findUnique({
      where: { email: org.adminEmail },
    });

    if (!orgAdmin) {
      console.warn(
        `  Warning: Org admin ${org.adminEmail} not found. Skipping ${org.name}.`,
      );
      continue;
    }

    // Upsert on the creator (unique per organization) so the seed can be re-run.
    // The update branch backfills the Cadence fields and current names on orgs seeded earlier.
    const slug = slugify(org.name);
    const createdOrg = await prisma.organization.upsert({
      where: { createdById: orgAdmin.id },
      update: { type: 'ORGANIZATION', name: org.name, slug },
      create: {
        name: org.name,
        type: 'ORGANIZATION',
        slug,
        description: org.description,
        website: org.website,
        status: org.status,
        createdAt: org.createdAt,
        createdById: orgAdmin.id,
        // Link approvedBy for ACTIVE and SUSPENDED orgs
        approvedById:
          org.status === 'ACTIVE' || org.status === 'SUSPENDED'
            ? superAdmin.id
            : null,
        approvedAt: org.approvedAt || null,
      },
    });

    // Update the org admin to be a member of their organization
    await prisma.user.update({
      where: { id: orgAdmin.id },
      data: { organizationId: createdOrg.id },
    });
    await prisma.organizationMembership.upsert({
      where: {
        userId_organizationId: {
          userId: orgAdmin.id,
          organizationId: createdOrg.id,
        },
      },
      update: { role: 'ORG_ADMIN', status: 'ACTIVE', leftAt: null },
      create: {
        userId: orgAdmin.id,
        organizationId: createdOrg.id,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });

    await createDefaultLifeAreas(prisma, createdOrg.id);

    console.log(
      `  Seeded organization: ${org.name} (${org.status}) - Admin: ${orgAdmin.email}`,
    );
  }

  console.log(`Organizations seeded: ${ORGANIZATIONS.length} total`);
}

// Users who signed up on their own: each owns a 1-member PERSONAL org
const PERSONAL_USERS = [
  {
    email: 'personal@example.com',
    name: 'Pat Personal',
  },
];

export async function seedPersonalOrganizations(prisma: PrismaClient) {
  console.log('Seeding personal users...');

  for (const personalUser of PERSONAL_USERS) {
    const user = await prisma.user.upsert({
      where: { email: personalUser.email },
      update: {},
      create: { ...personalUser, isConfirmed: true, role: 'MEMBER' },
    });

    const organization = await prisma.organization.upsert({
      where: { createdById: user.id },
      update: {},
      create: {
        name: `${personalUser.name}'s space`,
        type: 'PERSONAL',
        status: 'ACTIVE', // personal orgs need no super admin approval
        slug: slugify(personalUser.email.split('@')[0] ?? personalUser.name),
        createdById: user.id,
        approvedAt: new Date(),
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { organizationId: organization.id },
    });
    await prisma.organizationMembership.upsert({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: organization.id,
        },
      },
      update: { role: 'MEMBER', status: 'ACTIVE', leftAt: null },
      create: {
        userId: user.id,
        organizationId: organization.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });

    await createDefaultLifeAreas(prisma, organization.id);
  }

  console.log(
    `Personal users: ${PERSONAL_USERS.map((u) => u.email).join(', ')} seeded.`,
  );
}
