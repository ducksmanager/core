<template>
  <b-alert v-if="error" variant="danger" :model-value="true">
    {{ error }}
  </b-alert>
  <div v-else-if="!rewind">{{ $t("Chargement...") }}</div>
  <template v-else>
    <b-alert v-if="!rewind.personal" variant="info" :model-value="true">
      {{
        username
          ? $t(
              "{username} n'a ajouté aucun numéro à sa collection en {year}, mais voici ce qu'a fait la communauté !",
              { username, year },
            )
          : $t(
              "Vous n'avez ajouté aucun numéro à votre collection en {year}, mais voici ce qu'a fait la communauté !",
              { year },
            )
      }}
    </b-alert>
    <div class="cards">
      <RewindCard v-for="{ id, ...card } in cards" :key="id" v-bind="card" />
    </div>
  </template>
</template>

<script setup lang="ts">
import type { SuccessfulEventOutput } from "socket-call-client";

import type { ClientEvents as StatsServices } from "~dm-services/stats";

import { socketInjectionKey } from "../composables/useDmSocket";

type Rewind = SuccessfulEventOutput<StatsServices, "getRewind">;
type Personal = NonNullable<Rewind["personal"]>;

const { year, username = undefined } = defineProps<{
  year: number;
  username?: string;
}>();

const { stats: statsEvents, publicCollection: publicCollectionEvents } =
  inject(socketInjectionKey)!;
const { t: $t, locale } = useI18n();

let rewind = $shallowRef<Rewind>();
let error = $ref<string>();

const formatNumber = (value: number) => value.toLocaleString(locale.value);

const getPersonalityTexts = ({ type, value }: Personal["personality"]) =>
  ({
    scrooge: {
      value: $t("Picsou"),
      headline: $t("Un exemplaire ne me suffit jamais !"),
      detail: $t("{value} % de mes ajouts sont des doubles", { value }),
    },
    subscriber: {
      value: $t("À la page"),
      headline: $t("Les nouveautés n'ont aucun secret pour moi !"),
      detail: $t(
        "{value} % de mes ajouts sont des parutions de l'année ou des abonnements",
        { value },
      ),
    },
    archaeologist: {
      value: $t("Archéologue"),
      headline: $t("Plus c'est ancien, plus ça me plaît !"),
      detail: $t("{value} % de mes ajouts ont 40 ans ou plus", { value }),
    },
    globetrotter: {
      value: $t("Globe-trotter"),
      headline: $t("Ma collection ne connaît pas de frontières !"),
      detail: $t("Mes ajouts viennent de {value} pays", { value }),
    },
    completist: {
      value: $t("Complétiste"),
      headline: $t("Quand j'aime un magazine, je le veux en entier !"),
      detail: $t("{value} % de mes ajouts viennent du même magazine", {
        value,
      }),
    },
    eclectic: {
      value: $t("Éclectique"),
      headline: $t("Impossible de me ranger dans une case !"),
      detail: $t(
        "Mes ajouts viennent de {value} magazine | Mes ajouts viennent de {value} magazines différents",
        { value },
        value,
      ),
    },
  })[type];

const getPersonalCards = ({
  volume,
  biggestDay,
  characters: [topCharacter, ...otherCharacters],
  author,
  oldest,
  rarest,
  personality,
}: Personal) =>
  [
    {
      id: "volume",
      title: $t("Mon année en chiffres"),
      value: formatNumber(volume.issues),
      headline: volume.pages
        ? $t(
            "numéro ajouté, soit {pages} pages | numéros ajoutés, soit {pages} pages",
            { pages: formatNumber(volume.pages) },
            volume.issues,
          )
        : $t("numéro ajouté | numéros ajoutés", volume.issues),
      detail:
        volume.percentile === 100
          ? $t("Personne n'en a ajouté plus cette année !")
          : volume.percentile
            ? $t(
                "Plus que {percentile} % des collectionneurs actifs cette année",
                { percentile: volume.percentile },
              )
            : undefined,
      colors: ["#c0392b", "#6c1a4a"],
    },
    {
      id: "biggest-day",
      title: $t("Mon plus grand jour"),
      value: new Date(`${biggestDay.date}T12:00:00`).toLocaleDateString(
        locale.value,
        { day: "numeric", month: "long" },
      ),
      headline: $t(
        "{count} numéro ajouté ce jour-là | {count} numéros ajoutés ce jour-là",
        { count: formatNumber(biggestDay.issues) },
        biggestDay.issues,
      ),
      detail: $t("Soit {percentage} % de mes ajouts de l'année", {
        percentage: Math.round((100 * biggestDay.issues) / volume.issues),
      }),
      colors: ["#b9550c", "#7a1f1f"],
    },
    topCharacter
      ? ({
          id: "character",
          title: $t("Mon personnage de l'année"),
          value: topCharacter.name,
          headline: $t(
            "Présent dans {count} histoire ajoutée | Présent dans {count} histoires ajoutées",
            { count: formatNumber(topCharacter.stories) },
            topCharacter.stories,
          ),
          detail: otherCharacters.length
            ? $t("Suivi par {names}", {
                names: new Intl.ListFormat(locale.value).format(
                  otherCharacters.map(({ name }) => name),
                ),
              })
            : undefined,
          colors: ["#1f6fb2", "#1b2a6b"],
        } as const)
      : null,
    author
      ? ({
          id: "author",
          title: $t("Mon auteur de l'année"),
          value: author.name,
          headline: $t(
            "{count} histoire ajoutée | {count} histoires ajoutées",
            { count: formatNumber(author.stories) },
            author.stories,
          ),
          detail: $t("Je possède {percentage} % de ses histoires", {
            percentage: author.ownedPercentage || "< 1",
          }),
          colors: ["#6a3fa0", "#2b1d5c"],
        } as const)
      : null,
    oldest
      ? ({
          id: "oldest",
          title: $t("Ma plus ancienne trouvaille"),
          value: oldest.releaseYear.toString(),
          headline: oldest.title,
          detail:
            year > oldest.releaseYear
              ? $t(
                  "Paru il y a {count} an | Paru il y a {count} ans",
                  { count: year - oldest.releaseYear },
                  year - oldest.releaseYear,
                )
              : undefined,
          coverUrl: oldest.coverUrl,
          colors: ["#7a5a2e", "#3b2614"],
        } as const)
      : null,
    rarest
      ? ({
          id: "rarest",
          title: $t("Mon ajout le plus rare"),
          value: rarest.otherOwners
            ? $t(
                "{count} autre | {count} autres",
                { count: formatNumber(rarest.otherOwners) },
                rarest.otherOwners,
              )
            : $t("Unique !"),
          headline: rarest.title,
          detail: rarest.otherOwners
            ? $t(
                "C'est le nombre de collectionneurs qui le possèdent sur DucksManager",
              )
            : $t("Personne d'autre ne le possède sur DucksManager"),
          coverUrl: rarest.coverUrl,
          colors: ["#0f7b6c", "#0b3a4a"],
        } as const)
      : null,
    {
      id: "personality",
      title: $t("Mon profil de collectionneur"),
      ...getPersonalityTexts(personality),
      colors: ["#b03070", "#4a1a5e"],
    },
  ] as const;

const getCommunityCard = ({
  issues,
  collectors,
  newEdges,
  myContributions,
}: Rewind["community"]) =>
  ({
    id: "community",
    title: $t("L'année de la communauté"),
    value: formatNumber(issues),
    headline: $t(
      "numéro ajouté par {collectors} collectionneurs | numéros ajoutés par {collectors} collectionneurs",
      { collectors: formatNumber(collectors) },
      issues,
    ),
    detail: [
      $t(
        "{count} nouvelle tranche dans la bibliothèque. | {count} nouvelles tranches dans la bibliothèque.",
        { count: formatNumber(newEdges) },
        newEdges,
      ),
      ...(myContributions
        ? [
            $t(
              "J'ai apporté {count} contribution ! | J'ai apporté {count} contributions !",
              { count: formatNumber(myContributions) },
              myContributions,
            ),
          ]
        : []),
    ].join(" "),
    colors: ["#2e7d4f", "#123c3a"],
  }) as const;

const cards = $computed(() =>
  rewind
    ? [
        ...(rewind.personal ? getPersonalCards(rewind.personal) : []),
        getCommunityCard(rewind.community),
      ].filter((card) => card !== null)
    : [],
);

watch(
  [() => username, () => year, locale],
  async ([newUsername, newYear, newLocale], _old, onCleanup) => {
    let isStale = false;
    onCleanup(() => {
      isStale = true;
    });
    const options = {
      year: newYear,
      languagecode: getCurrentLocaleShortKey(newLocale),
    };
    rewind = undefined;
    error = undefined;
    try {
      const newRewind = await (newUsername
        ? publicCollectionEvents.getPublicRewind(newUsername, options)
        : statsEvents.getRewind(options));
      if (!isStale) {
        rewind = newRewind;
      }
    } catch (e) {
      console.error(e);
      if (!isStale) {
        error = ["User not found", "This user does not allow sharing"].includes(
          (e as { error: string }).error,
        )
          ? $t(
              "Le rewind de {username} n'est pas accessible. Cet utilisateur n'existe pas ou ne partage pas sa collection.",
              { username: newUsername },
            )
          : $t("Ce rewind n'a pas pu être chargé. Réessayez plus tard.");
      }
    }
  },
  { immediate: true },
);
</script>

<style scoped lang="scss">
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: 2rem 1.5rem;
}
</style>
