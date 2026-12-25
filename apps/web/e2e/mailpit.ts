import { expect, type APIRequestContext } from '@playwright/test';

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/** Returns the IDs of emails already in Mailpit for `email`. */
export async function snapshotMailpitMessageIds(
  request: APIRequestContext,
  email: string,
): Promise<Set<string>> {
  const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:"${email}"` },
  });
  const { messages } = (await search.json()) as {
    messages: { ID: string }[];
  };
  return new Set(messages.map((message) => message.ID));
}

/** Waits for the sign-in email to reach Mailpit and returns its link. */
export async function readMagicLink(
  request: APIRequestContext,
  email: string,
  excludeIds?: ReadonlySet<string>,
): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
          params: { query: `to:"${email}"` },
        });
        const { messages } = (await search.json()) as {
          messages: { ID: string }[];
        };
        const newest = messages.find((message) => !excludeIds?.has(message.ID));
        if (!newest) return undefined;
        const message = await request.get(
          `${MAILPIT_URL}/api/v1/message/${newest.ID}`,
        );
        const { Text, HTML } = (await message.json()) as {
          Text: string;
          HTML: string;
        };
        link = `${Text}\n${HTML}`.match(
          /https?:\/\/[^\s"'<>]+\/auth\/verify\?token=[\w-]+/,
        )?.[0];
        return link;
      },
      {
        message: `No sign-in email for ${email} in Mailpit. If apps/api/.env has SMTP credentials, start the API with SMTP_HOST="".`,
      },
    )
    .toBeTruthy();
  return link!;
}
