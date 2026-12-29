<route lang="yaml">
alias: [/rewind]
</route>

<template>
  <div v-if="user && user.username !== 'demo'" class="mb-4">
    <template v-if="user.allowSharing">
      <b-alert variant="info" :model-value="true">
        <i18n-t
          keypath="Votre rewind peut être consulté par les autres visiteurs de DucksManager à l'adresse {link_to_public_rewind}. Si vous ne le souhaitez pas, désactivez le partage de collection dans la page {link_to_my_account}."
        >
          <template #link_to_public_rewind>
            <router-link :to="publicPath">{{ publicUrl }}</router-link>
          </template>
          <template #link_to_my_account>
            <router-link to="/collection/account">{{
              $t("Mon compte")
            }}</router-link>
          </template>
        </i18n-t>
      </b-alert>
      <SharePage
        v-if="showShareButtons"
        :title="$t('Mon rewind DucksManager {year} !', { year })"
        :url="publicUrl"
      />
      <b-button v-else size="sm" @click="showShareButtons = true">
        {{ $t("Partager mon rewind") }}
      </b-button>
    </template>
    <b-alert v-else variant="warning" :model-value="true">
      <i18n-t
        keypath="Votre rewind ne peut pas être consulté par les autres visiteurs de DucksManager. Si vous souhaitez qu'il soit accessible, activez le partage de collection dans la page {link_to_my_account}."
      >
        <template #link_to_my_account>
          <router-link to="/collection/account">{{
            $t("Mon compte")
          }}</router-link>
        </template>
      </i18n-t>
    </b-alert>
  </div>
  <RewindCards :year="year" />
</template>

<script setup lang="ts">
const { user } = storeToRefs(collection());
const year = useRewindYear();

const publicPath = $computed(
  () => `/rewind/${encodeURIComponent(user.value?.username ?? "")}`,
);
const publicUrl = $computed(() => window.location.origin + publicPath);

let showShareButtons = $ref(false);
</script>
