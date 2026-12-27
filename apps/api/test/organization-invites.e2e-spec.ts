import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import type { UserRole } from '@repo/db';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';
import { hashToken } from './../src/common';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Organization invites (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const email = (label: string) => `e2e-inv-${label}-${runId}@example.com`;

  // Session cookies keyed by persona
  const cookie: Record<string, string> = {};
  const cookieFor = (label: string): string => {
    const value = cookie[label];
    if (!value) throw new Error(`No session for persona "${label}"`);
    return value;
  };

  /** Creates a user (and, for an admin, their org) and signs them in. */
  async function persona(
    label: string,
    role: UserRole,
    organizationId?: string,
  ): Promise<string> {
    const user = await prisma.user.create({
      data: {
        name: label,
        email: email(label),
        role,
        isConfirmed: true,
        organizationId,
      },
    });
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: {
          userId: user.id,
          organizationId,
          role,
          status: 'ACTIVE',
        },
      });
    }
    cookie[label] =
      `${SESSION_COOKIE_NAME}=${await sessions.createSession(user.id)}`;
    return user.id;
  }

  async function organizationFor(
    adminLabel: string,
    status: 'ACTIVE' | 'PENDING',
  ): Promise<string> {
    const adminId = await persona(adminLabel, 'ORG_ADMIN');
    const org = await prisma.organization.create({
      data: {
        name: `Org ${adminLabel}`,
        slug: `e2e-inv-${adminLabel}-${runId}`,
        status,
        createdById: adminId,
      },
    });
    await prisma.user.update({
      where: { id: adminId },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: adminId,
        organizationId: org.id,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });
    return org.id;
  }

  let orgA: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);

    orgA = await organizationFor('admina', 'ACTIVE');
    await persona('coacha', 'COACH', orgA);
    await persona('membera', 'MEMBER', orgA);
    await organizationFor('adminb', 'ACTIVE');
    await organizationFor('pending', 'PENDING');
    // Boots the app and signs in six personas: more than Jest's 5s default
  }, 30_000);

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: {
        email: { startsWith: 'e2e-inv-', endsWith: `-${runId}@example.com` },
      },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    // Clears the Redis cache as well as the DB rows
    await Promise.all(ids.map((id) => sessions.deleteAllUserSessions(id)));
    // Deleting the creators also deletes their organizations (and everything
    // in them); one statement, so no member is left behind to block it
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /organizations/invites is not swallowed by /organizations/:id', () => {
    return http()
      .get('/organizations/invites')
      .set('Cookie', cookieFor('coacha'))
      .expect(200, { invites: [] });
  });

  it('forbids members from listing or creating invites', async () => {
    await http()
      .get('/organizations/invites')
      .set('Cookie', cookieFor('membera'))
      .expect(403);
    await http()
      .post('/organizations/invites')
      .set('Cookie', cookieFor('membera'))
      .send({ targetRole: 'MEMBER' })
      .expect(403);
  });

  it('forbids a coach from inviting a coach', () => {
    return http()
      .post('/organizations/invites')
      .set('Cookie', cookieFor('coacha'))
      .send({ targetRole: 'COACH' })
      .expect(403);
  });

  it('forbids inviting from an organization that is not ACTIVE', () => {
    return http()
      .post('/organizations/invites')
      .set('Cookie', cookieFor('pending'))
      .send({ targetRole: 'MEMBER' })
      .expect(403);
  });

  describe('invite → signup', () => {
    let inviteUrl: string;

    it('creates an invite and returns its link once', async () => {
      const res = await http()
        .post('/organizations/invites')
        .set('Cookie', cookieFor('admina'))
        .send({ email: email('joiner'), targetRole: 'COACH' })
        .expect(201);

      const body = res.body as {
        inviteUrl: string;
        invite: { status: string };
      };
      inviteUrl = body.inviteUrl;
      expect(inviteUrl).toContain('/login?invite=');
      expect(body.invite.status).toBe('PENDING');
    });

    it("lists it for the org's coach, but not for another org", async () => {
      const own = await http()
        .get('/organizations/invites')
        .set('Cookie', cookieFor('coacha'))
        .expect(200);
      expect((own.body as { invites: unknown[] }).invites).toHaveLength(1);

      await http()
        .get('/organizations/invites')
        .set('Cookie', cookieFor('adminb'))
        .expect(200, { invites: [] });
    });

    it('signing up with the link joins org A with the invite role', async () => {
      const token = new URL(inviteUrl).searchParams.get('invite');
      await http()
        .post('/auth/register')
        .send({ name: 'Joiner', email: email('joiner'), inviteToken: token })
        .expect(201);

      const joiner = await prisma.user.findUniqueOrThrow({
        where: { email: email('joiner') },
      });
      expect(joiner.organizationId).toBe(orgA);
      expect(joiner.role).toBe('COACH');
    });

    it('rejects the same link a second time', async () => {
      const token = new URL(inviteUrl).searchParams.get('invite');
      await http()
        .post('/auth/register')
        .send({ name: 'Again', email: email('again'), inviteToken: token })
        .expect(400);
    });

    it('shows the invite as ACCEPTED', async () => {
      const res = await http()
        .get('/organizations/invites')
        .set('Cookie', cookieFor('admina'))
        .expect(200);
      const { invites } = res.body as { invites: { status: string }[] };
      expect(invites[0]?.status).toBe('ACCEPTED');
    });
  });

  it('rejects an expired invite token', async () => {
    const token = randomBytes(32).toString('hex');
    await prisma.organizationInvite.create({
      data: {
        organizationId: orgA,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    await http()
      .post('/auth/register')
      .send({ name: 'Late', email: email('late'), inviteToken: token })
      .expect(400);
  });
});
