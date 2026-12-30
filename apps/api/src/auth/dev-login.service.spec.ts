import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { isDemoEmail } from '../common/demo-email';
import { DevLoginService } from './dev-login.service';
import { SessionService } from './session.service';
import { PrismaService } from '../database/prisma.service';

describe('DevLoginService', () => {
  let service: DevLoginService;
  const prisma = {
    user: { findMany: jest.fn(), findUnique: jest.fn() },
    organizationMembership: { findMany: jest.fn() },
  };
  const sessionService = {
    createSession: jest.fn(),
    resolveDefaultActiveMembership: jest.fn(),
  };
  const originalEnv = { ...process.env };

  const demoUser = {
    id: 'user-1',
    email: 'member@techcorp.example.com',
    name: 'Maya Member',
    role: 'MEMBER',
    organizationId: 'org-1',
    organization: null,
    isConfirmed: true,
    onboardingCompleted: false,
    timezone: 'UTC',
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.DEV_LOGIN_ENABLED = 'true';
    process.env.NODE_ENV = 'development';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DevLoginService,
        { provide: PrismaService, useValue: prisma },
        { provide: SessionService, useValue: sessionService },
      ],
    }).compile();

    service = module.get<DevLoginService>(DevLoginService);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('isDemoEmail', () => {
    it.each([
      ['member@techcorp.example.com', true],
      ['personal@example.com', true],
      ['admin@bootcamp-starter.local', true],
      ['someone@gmail.com', false],
      ['me@example.com.evil.io', false],
    ])('%s -> %s', (email, expected) => {
      expect(isDemoEmail(email)).toBe(expected);
    });
  });

  it('is unavailable unless DEV_LOGIN_ENABLED is true', async () => {
    process.env.DEV_LOGIN_ENABLED = 'false';

    await expect(service.listAccounts()).rejects.toThrow(NotFoundException);
    await expect(service.login(demoUser.email)).rejects.toThrow(
      NotFoundException,
    );
    expect(sessionService.createSession).not.toHaveBeenCalled();
  });

  it('is unavailable in production even when enabled', async () => {
    process.env.NODE_ENV = 'production';

    await expect(service.login(demoUser.email)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('refuses a non-demo email without looking it up', async () => {
    await expect(service.login('someone@gmail.com')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(sessionService.createSession).not.toHaveBeenCalled();
  });

  it('creates a session for a demo account', async () => {
    prisma.user.findUnique.mockResolvedValue(demoUser);
    prisma.organizationMembership.findMany.mockResolvedValue([]);
    sessionService.createSession.mockResolvedValue('session-1');
    sessionService.resolveDefaultActiveMembership.mockResolvedValue(null);

    const result = await service.login(demoUser.email);

    expect(sessionService.createSession).toHaveBeenCalledWith(demoUser.id);
    expect(result.sessionId).toBe('session-1');
    expect(result.user.email).toBe(demoUser.email);
  });

  it('lists demo accounts', async () => {
    prisma.user.findMany.mockResolvedValue([demoUser]);

    await expect(service.listAccounts()).resolves.toEqual([demoUser]);
  });
});
