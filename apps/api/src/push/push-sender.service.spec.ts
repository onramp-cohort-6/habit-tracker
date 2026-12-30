import { sendNotification, WebPushError } from 'web-push';
import type { PushMessage } from '@repo/contracts';
import { PushSenderService } from './push-sender.service';

jest.mock('web-push', () => ({
  ...jest.requireActual<typeof import('web-push')>('web-push'),
  sendNotification: jest.fn(),
}));

const send = jest.mocked(sendNotification);
const device = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/secret',
  p256dh: 'key',
  auth: 'auth',
};
const message: PushMessage = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'VOUCHER',
  title: 'Cadence',
  body: 'You have news about a reward',
  link: '/rewards',
};
const answer = (status: number) =>
  new WebPushError('no', status, {}, 'body', device.endpoint);

describe('PushSenderService', () => {
  const env = process.env;
  const sender = new PushSenderService();

  beforeEach(() => {
    send.mockReset();
    process.env = {
      ...env,
      VAPID_PUBLIC_KEY: 'public',
      VAPID_PRIVATE_KEY: 'private',
      VAPID_SUBJECT: 'mailto:team@example.com',
    };
  });
  afterAll(() => {
    process.env = env;
  });

  it('is off without keys', async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    expect(sender.publicKey).toBeNull();
    await expect(sender.send(device, message)).resolves.toBe('REFUSED');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the message to the device', async () => {
    send.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
    await expect(sender.send(device, message)).resolves.toBe('SENT');
    expect(send).toHaveBeenCalledWith(
      {
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
      },
      JSON.stringify(message),
      expect.objectContaining({ TTL: 43200, timeout: 10000 }),
    );
  });

  it.each([
    [404, 'GONE'],
    [410, 'GONE'],
    [400, 'REFUSED'],
    [413, 'REFUSED'],
  ])('answers %i with %s', async (status, result) => {
    send.mockRejectedValue(answer(status));
    await expect(sender.send(device, message)).resolves.toBe(result);
  });

  it.each([answer(429), answer(503), new Error('timeout')])(
    'throws to try again after %s, without the secret address',
    async (cause) => {
      send.mockRejectedValue(cause);
      const failure = sender.send(device, message);
      await expect(failure).rejects.toThrow(/push service/);
      await expect(failure).rejects.not.toThrow(/secret/);
    },
  );
});
