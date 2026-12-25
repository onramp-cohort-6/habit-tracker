import { prisma } from '../../src/client';
import { seedSuperAdmins, seedOrgAdmins, seedMembers } from './seedUsers';
import {
  seedOrganizations,
  seedPersonalOrganizations,
} from './seedOrganizations';
import { seedTechCorpProgram } from './seedTechCorpProgram';

async function main() {
  // Seed users first (org admins need to exist before organizations)
  await seedSuperAdmins(prisma);
  await seedOrgAdmins(prisma);

  // Seed organizations (links org admins to their orgs)
  await seedOrganizations(prisma);

  // Members and coaches belong to an organization, so they come after it
  await seedMembers(prisma);

  // Personal signups own their own PERSONAL organization
  await seedPersonalOrganizations(prisma);

  // Profiles, habits and check-ins for the demo walkthrough
  await seedTechCorpProgram(prisma);
}
main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
