export interface PersonalityInput {
  year: number;
  additions: {
    issuecode: string;
    publicationcode?: string;
    releaseYear?: number;
    isSubscription: boolean;
    isDuplicate: boolean;
  }[];
}

const OLD_ISSUE_AGE = 40;

export const getPersonality = ({ year, additions }: PersonalityInput) => {
  const percentage = (predicate: (a: (typeof additions)[number]) => boolean) =>
    Math.round((100 * additions.filter(predicate).length) / additions.length);

  const publicationcodes = additions
    .map(({ publicationcode }) => publicationcode)
    .filter((publicationcode) => publicationcode !== undefined);
  const countPerPublication = new Map<string, number>();
  for (const publicationcode of publicationcodes) {
    countPerPublication.set(
      publicationcode,
      (countPerPublication.get(publicationcode) ?? 0) + 1,
    );
  }
  const countries = new Set(
    publicationcodes.map((publicationcode) => publicationcode.split("/")[0]),
  ).size;

  // Each threshold is the value from which the trait is considered remarkable
  const traits = [
    {
      type: "scrooge",
      value: percentage(({ isDuplicate }) => isDuplicate),
      threshold: 20,
    },
    {
      type: "subscriber",
      value: percentage(
        ({ isSubscription, releaseYear }) =>
          isSubscription || releaseYear === year,
      ),
      threshold: 50,
    },
    {
      type: "archaeologist",
      value: percentage(
        ({ releaseYear }) =>
          releaseYear !== undefined && year - releaseYear >= OLD_ISSUE_AGE,
      ),
      threshold: 40,
    },
    { type: "globetrotter", value: countries, threshold: 4 },
    {
      type: "completist",
      value: Math.round(
        (100 * Math.max(0, ...countPerPublication.values())) / additions.length,
      ),
      threshold: 60,
    },
  ] as const;

  const [strongest] = traits
    .filter(({ value, threshold }) => value >= threshold)
    .sort((a, b) => b.value / b.threshold - a.value / a.threshold);

  return strongest && additions.length >= 5
    ? ({ type: strongest.type, value: strongest.value } as const)
    : ({ type: "eclectic", value: countPerPublication.size } as const);
};
