import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { hashToken } from './../src/common';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Registration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  // Unique per run so the suite can be re-run against the same database
  const runId = randomBytes(4).toString('hex');
  const email = (label: string) => `e2e-${label}-${runId}@example.com`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Orgs are created by (Restrict) their creator, so remove orgs first
    const users = await prisma.user.findMany({
      where: {
        email: { startsWith: 'e2e-', endsWith: `-${runId}@example.com` },
      },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    // Deleting the creators also deletes their organizations (and everything
    // in them); one statement, so no member is left behind to block it
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  it('POST /auth/register creates a personal workspace with life areas', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'E2E Personal', email: email('personal') })
      .expect(201, { success: true });

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: email('personal') },
      include: { organization: { include: { lifeAreas: true } } },
    });
    expect(user.role).toBe('MEMBER');
    expect(user.isConfirmed).toBe(false);
    expect(user.organization?.type).toBe('PERSONAL');
    expect(user.organization?.status).toBe('ACTIVE');
    expect(user.organization?.lifeAreas).toHaveLength(4);

    const links = await prisma.magicLink.count({ where: { userId: user.id } });
    expect(links).toBe(1);
  });

  it('POST /auth/register rejects a duplicate email with 409', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Again', email: email('personal').toUpperCase() })
      .expect(409);
  });

  it('POST /auth/register validates the body', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: '', email: 'nope' })
      .expect(400);
  });

  it('POST /auth/register-organization creates a PENDING org and its admin', async () => {
    await request(app.getHttpServer())
      .post('/auth/register-organization')
      .send({
        name: 'E2E Admin',
        email: email('orgadmin'),
        organizationName: 'E2E Org',
        website: 'https://e2e.example.com',
      })
      .expect(201, { success: true });

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: email('orgadmin') },
      include: { organization: { include: { lifeAreas: true } } },
    });
    expect(admin.role).toBe('ORG_ADMIN');
    expect(admin.organization?.type).toBe('ORGANIZATION');
    expect(admin.organization?.status).toBe('PENDING');
    expect(admin.organization?.lifeAreas).toHaveLength(4);
  });

  describe('with an invite token', () => {
    const token = randomBytes(32).toString('hex');

    beforeAll(async () => {
      const owner = await prisma.user.create({
        data: { name: 'E2E Owner', email: email('owner'), role: 'ORG_ADMIN' },
      });
      const org = await prisma.organization.create({
        data: {
          name: 'E2E Invite Org',
          slug: `e2e-org-${runId}`,
          status: 'ACTIVE',
          createdById: owner.id,
        },
      });
      await prisma.organizationInvite.create({
        data: {
          organizationId: org.id,
          tokenHash: hashToken(token),
          targetRole: 'COACH',
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });
    });

    it('joins the inviting org with the invite role', async () => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ name: 'E2E Coach', email: email('coach'), inviteToken: token })
        .expect(201);

      const coach = await prisma.user.findUniqueOrThrow({
        where: { email: email('coach') },
        include: { organization: true },
      });
      expect(coach.role).toBe('COACH');
      expect(coach.organization?.slug).toBe(`e2e-org-${runId}`);
    });

    it('refuses to reuse an accepted invite and creates no user', async () => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ name: 'Late', email: email('late'), inviteToken: token })
        .expect(400);

      const late = await prisma.user.findUnique({
        where: { email: email('late') },
      });
      expect(late).toBeNull();
    });
  });
});
