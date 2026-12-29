import { useSocketEvents } from "socket-call-server";
import { ev } from "socket-call-server/valibot";
import * as v from "valibot";

import type { issue, user } from "~prisma-schemas/schemas/dm";
import { prismaClient as prismaDm } from "~prisma-schemas/schemas/dm/client";
import { prismaClient as prismaCoa } from "~prisma-schemas/schemas/coa/client";

import namespaces from "../namespaces";
import { getUserRewind, rewindOptionsSchema } from "../stats/rewind";

const getSharingUser = async (username: string) => {
  let user: user;
  try {
    user = await prismaDm.user.findFirstOrThrow({
      where: { username },
    });
  } catch (_e) {
    return { error: "User not found" };
  }
  if (!user.allowSharing) {
    return { error: "This user does not allow sharing" };
  }
  return user;
};

const listenEvents = () => ({
  getPublicRewind: ev(
    v.string(),
    rewindOptionsSchema,
  )(async (username, options) => {
    const user = await getSharingUser(username);
    if ("error" in user) {
      return { error: user.error };
    }
    return getUserRewind(user.id, options);
  }),

  getPublicCollection: ev(v.string())(async (username) => {
    const user = await getSharingUser(username);
    if ("error" in user) {
      return { error: user.error };
    }
    return {
      issues: await prismaDm.issue
        .findMany({
          where: {
            userId: user.id,
            issuecode: {
              not: null,
            },
          },
        })
        .then((issues) =>
          prismaCoa.augmentIssueArrayWithInducksData(
            issues as (issue & { issuecode: string })[],
          ),
        )
        .then((issues) =>
          issues.map((issue) => ({
            ...issue,
            labelIds: [] as number[],
          })),
        ),
    };
  }),
});

export const { client, server } = useSocketEvents<typeof listenEvents>(
  namespaces.PUBLIC_COLLECTION,
  {
    listenEvents,
    middlewares: [],
  },
);

export type ClientEvents = (typeof client)["emitEvents"];
