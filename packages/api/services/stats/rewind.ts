import { ev } from "socket-call-server/valibot";
import * as v from "valibot";

import { Prisma as PrismaCoa } from "~prisma-schemas/schemas/coa";
import { prismaClient as prismaCoa } from "~prisma-schemas/schemas/coa/client";
import { prismaClient as prismaDm } from "~prisma-schemas/schemas/dm/client";

import type { UserServices } from "../../index";
import { getCoverUrls } from "../coa/issue-details";
import { getPersonality } from "./rewindPersonality";

interface Addition {
  issuecode: string;
  date: string;
  isSubscription: boolean;
}

const getYearBounds = (year: number) => [`${year}-01-01`, `${year + 1}-01-01`];

const getAdditions = async (
  userId: number,
  year: number,
): Promise<Addition[]> => {
  const [start, end] = getYearBounds(year);
  return (
    await prismaDm.$queryRaw<
      { issuecode: string; date: string; isSubscription: number }[]
    >`
      SELECT numeros.issuecode,
             DATE_FORMAT(COALESCE(achats.Date, numeros.DateAjout), '%Y-%m-%d') AS date,
             numeros.Abonnement AS isSubscription
      FROM numeros
               LEFT JOIN achats ON achats.ID_Acquisition = numeros.ID_Acquisition
          AND achats.ID_User = numeros.ID_Utilisateur
      WHERE numeros.ID_Utilisateur = ${userId}
        AND numeros.issuecode IS NOT NULL
        AND COALESCE(achats.Date, numeros.DateAjout) >= ${start}
        AND COALESCE(achats.Date, numeros.DateAjout) < ${end}
      ORDER BY date, numeros.ID`
  ).map((addition) => ({
    ...addition,
    isSubscription: Boolean(Number(addition.isSubscription)),
  }));
};

const fetchAdditionCountPerUser = async (year: number) => {
  const [start, end] = getYearBounds(year);
  return (
    await prismaDm.$queryRaw<{ userId: number; additions: bigint }[]>`
      SELECT users.ID AS userId, COUNT(*) AS additions
      FROM numeros
               INNER JOIN users ON users.ID = numeros.ID_Utilisateur
               LEFT JOIN achats ON achats.ID_Acquisition = numeros.ID_Acquisition
          AND achats.ID_User = numeros.ID_Utilisateur
      WHERE COALESCE(achats.Date, numeros.DateAjout) >= ${start}
        AND COALESCE(achats.Date, numeros.DateAjout) < ${end}
        AND users.username <> 'demo'
        AND users.username NOT LIKE 'test%'
      GROUP BY users.ID`
  ).map(({ userId, additions }) => ({
    userId,
    additions: Number(additions),
  }));
};

const COUNT_CACHE_TTL_MS = 10 * 60_000;
const countPerUserCache = new Map<
  number,
  {
    expiresAt: number;
    counts: ReturnType<typeof fetchAdditionCountPerUser>;
  }
>();

// Scans the additions of all the users, and is reachable without authentication
const getAdditionCountPerUser = (year: number) => {
  const cached = countPerUserCache.get(year);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.counts;
  }
  const counts = fetchAdditionCountPerUser(year);
  countPerUserCache.set(year, {
    expiresAt: Date.now() + COUNT_CACHE_TTL_MS,
    counts,
  });
  counts.catch(() => countPerUserCache.delete(year));
  return counts;
};

const getCommunity = async (
  userId: number,
  year: number,
  countPerUser: { additions: number }[],
) => {
  const date = {
    gte: new Date(Date.UTC(year, 0, 1)),
    lt: new Date(Date.UTC(year + 1, 0, 1)),
  };
  const [newEdges, myContributions] = await Promise.all([
    prismaDm.edge.count({ where: { creationDate: date } }),
    prismaDm.userContribution.count({ where: { userId, date } }),
  ]);
  return {
    collectors: countPerUser.length,
    issues: countPerUser.reduce((acc, { additions }) => acc + additions, 0),
    newEdges,
    myContributions,
  };
};

const getTopCharacters = async (issuecodes: string[], languagecode: string) => {
  const characters = await prismaCoa.$queryRaw<
    { charactercode: string; name: string | null; stories: bigint }[]
  >`
    SELECT appearance.charactercode,
           (SELECT names.charactername
            FROM inducks_charactername names
            WHERE names.charactercode = appearance.charactercode
              AND names.languagecode = ${languagecode}
            ORDER BY names.preferred = 'Y' DESC, names.charactername
            LIMIT 1)                     AS name,
           COUNT(DISTINCT sv.storycode) AS stories
    FROM inducks_entry entry
             INNER JOIN inducks_storyversion sv USING (storyversioncode)
             INNER JOIN inducks_appearance appearance USING (storyversioncode)
    WHERE entry.issuecode IN (${PrismaCoa.join(issuecodes)})
      AND sv.kind = 'n'
      AND sv.storycode <> ''
      AND appearance.charactercode NOT IN ('', '--', '?')
    GROUP BY appearance.charactercode
    ORDER BY stories DESC, appearance.charactercode
    LIMIT 3`;

  const fallbackNames = (
    await prismaCoa.inducks_character.findMany({
      select: { charactercode: true, charactername: true },
      where: {
        charactercode: {
          in: characters.map(({ charactercode }) => charactercode),
        },
      },
    })
  ).groupBy("charactercode", "charactername");

  return characters.map(({ charactercode, name, stories }) => ({
    name: name || fallbackNames[charactercode] || charactercode,
    stories: Number(stories),
  }));
};

const getTopAuthor = async (
  issuecodes: string[],
  collectionIssuecodes: string[],
) => {
  const [author] = await prismaCoa.$queryRaw<
    { personcode: string; fullname: string | null; stories: bigint }[]
  >`
    SELECT job.personcode, person.fullname, COUNT(DISTINCT sv.storycode) AS stories
    FROM inducks_entry entry
             INNER JOIN inducks_storyversion sv USING (storyversioncode)
             INNER JOIN inducks_storyjob job USING (storyversioncode)
             INNER JOIN inducks_person person USING (personcode)
    WHERE entry.issuecode IN (${PrismaCoa.join(issuecodes)})
      AND sv.kind = 'n'
      AND sv.storycode <> ''
      AND job.plotwritartink IN ('p', 'w', 'a')
      AND job.personcode <> '?'
      AND (person.isfake IS NULL OR person.isfake <> 'Y')
    GROUP BY job.personcode, person.fullname
    ORDER BY stories DESC, job.personcode
    LIMIT 1`;
  if (!author) {
    return null;
  }

  const authorStories = PrismaCoa.sql`
    FROM inducks_storyjob job
             INNER JOIN inducks_storyversion sv USING (storyversioncode)`;
  const isAuthorStory = PrismaCoa.sql`
    job.personcode = ${author.personcode}
      AND job.plotwritartink IN ('p', 'w', 'a')
      AND sv.kind = 'n'
      AND sv.storycode <> ''`;
  const [[total], [owned]] = await Promise.all([
    prismaCoa.$queryRaw<{ stories: bigint }[]>`
      SELECT COUNT(DISTINCT sv.storycode) AS stories
      ${authorStories}
      WHERE ${isAuthorStory}`,
    prismaCoa.$queryRaw<{ stories: bigint }[]>`
      SELECT COUNT(DISTINCT sv.storycode) AS stories
      ${authorStories}
               INNER JOIN inducks_entry entry USING (storyversioncode)
      WHERE ${isAuthorStory}
        AND entry.issuecode IN (${PrismaCoa.join(collectionIssuecodes)})`,
  ]);

  return {
    name: author.fullname || author.personcode,
    stories: Number(author.stories),
    ownedPercentage: Math.floor(
      (100 * Number(owned.stories)) / Number(total.stories),
    ),
  };
};

const getOwnerCounts = async (issuecodes: string[]) =>
  (
    await prismaDm.issue.groupBy({
      by: ["issuecode", "userId"],
      where: { issuecode: { in: issuecodes } },
    })
  ).reduce(
    (acc, { issuecode }) => acc.set(issuecode!, (acc.get(issuecode!) ?? 0) + 1),
    new Map<string, number>(),
  );

const getBiggestDay = (additions: Addition[]) => {
  const countPerDay = new Map<string, number>();
  for (const { date } of additions) {
    countPerDay.set(date, (countPerDay.get(date) ?? 0) + 1);
  }
  const [date, issues] = [...countPerDay].reduce((max, current) =>
    current[1] > max[1] ? current : max,
  );
  return { date, issues };
};

const getPersonal = async (
  userId: number,
  year: number,
  languagecode: string,
  additions: Addition[],
  countPerUser: { userId: number; additions: number }[],
) => {
  const issuecodes = [...new Set(additions.map(({ issuecode }) => issuecode))];

  const copiesPerIssuecode = (
    await prismaDm.issue.groupBy({
      by: ["issuecode"],
      _count: { id: true },
      where: { userId, issuecode: { not: null } },
    })
  ).reduce(
    (acc, { issuecode, _count }) => acc.set(issuecode!, _count.id),
    new Map<string, number>(),
  );

  const [inducksIssues, ownerCounts, characters, author] = await Promise.all([
    prismaCoa.inducks_issue
      .findMany({
        select: {
          issuecode: true,
          publicationcode: true,
          issuenumber: true,
          pages: true,
          filledoldestdate: true,
        },
        where: { issuecode: { in: issuecodes } },
      })
      .then(
        (issues) => new Map(issues.map((issue) => [issue.issuecode, issue])),
      ),
    getOwnerCounts(issuecodes),
    getTopCharacters(issuecodes, languagecode),
    getTopAuthor(issuecodes, [...copiesPerIssuecode.keys()]),
  ]);

  const getReleaseDate = (issuecode: string) => {
    const date = inducksIssues.get(issuecode)?.filledoldestdate;
    return date && /^[12]\d{3}/.test(date) ? date : undefined;
  };
  const getReleaseYear = (issuecode: string) => {
    const date = getReleaseDate(issuecode);
    return date ? parseInt(date) : undefined;
  };

  const issuecodesByAge = issuecodes
    .filter((issuecode) => inducksIssues.has(issuecode))
    .sort((a, b) =>
      (getReleaseDate(a) ?? "9999").localeCompare(getReleaseDate(b) ?? "9999"),
    );
  const oldest = issuecodesByAge.find((issuecode) => getReleaseDate(issuecode));
  const rarest = issuecodesByAge.reduce<string | undefined>(
    (min, issuecode) =>
      min === undefined || ownerCounts.get(issuecode)! < ownerCounts.get(min)!
        ? issuecode
        : min,
    undefined,
  );

  const highlighted = [
    ...new Set([oldest, rarest].filter((code) => code !== undefined)),
  ];
  const [covers, publicationNames] = await Promise.all([
    getCoverUrls(highlighted).then((data) =>
      data.groupBy("issuecode", "fullUrl"),
    ),
    prismaCoa.inducks_publication
      .findMany({
        select: { publicationcode: true, title: true },
        where: {
          publicationcode: {
            in: highlighted.map(
              (issuecode) => inducksIssues.get(issuecode)!.publicationcode,
            ),
          },
        },
      })
      .then((data) => data.groupBy("publicationcode", "title")),
  ]);
  const describeIssue = (issuecode: string) => {
    const { publicationcode, issuenumber } = inducksIssues.get(issuecode)!;
    return {
      title: `${publicationNames[publicationcode] || publicationcode} ${issuenumber}`,
      coverUrl: covers[issuecode] as string | undefined,
    };
  };

  const otherCollectors = countPerUser.filter((user) => user.userId !== userId);

  return {
    volume: {
      issues: additions.length,
      pages: additions.reduce(
        (acc, { issuecode }) =>
          acc + (parseInt(inducksIssues.get(issuecode)?.pages ?? "") || 0),
        0,
      ),
      percentile: otherCollectors.length
        ? Math.floor(
            (100 *
              otherCollectors.filter(
                (user) => user.additions < additions.length,
              ).length) /
              otherCollectors.length,
          )
        : 0,
    },
    biggestDay: getBiggestDay(additions),
    characters,
    author,
    oldest: oldest
      ? { ...describeIssue(oldest), releaseYear: getReleaseYear(oldest)! }
      : null,
    rarest: rarest
      ? {
          ...describeIssue(rarest),
          otherOwners: ownerCounts.get(rarest)! - 1,
        }
      : null,
    personality: getPersonality({
      year,
      additions: additions.map(({ issuecode, isSubscription }) => ({
        issuecode,
        isSubscription,
        publicationcode: inducksIssues.get(issuecode)?.publicationcode,
        releaseYear: getReleaseYear(issuecode),
        isDuplicate: copiesPerIssuecode.get(issuecode)! > 1,
      })),
    }),
  };
};

export const rewindOptionsSchema = v.object({
  year: v.pipe(v.number(), v.integer(), v.minValue(2000), v.maxValue(2100)),
  languagecode: v.pipe(v.string(), v.maxLength(7)),
});

export const getUserRewind = async (
  userId: number,
  { year, languagecode }: v.InferOutput<typeof rewindOptionsSchema>,
) => {
  const [additions, countPerUser] = await Promise.all([
    getAdditions(userId, year),
    getAdditionCountPerUser(year),
  ]);
  const [community, personal] = await Promise.all([
    getCommunity(userId, year, countPerUser),
    additions.length
      ? getPersonal(userId, year, languagecode, additions, countPerUser)
      : null,
  ]);
  return { year, community, personal };
};

export default ({ _socket }: UserServices) => ({
  getRewind: ev(rewindOptionsSchema)(async (options) =>
    getUserRewind(_socket.data.user.id, options),
  ),
});
