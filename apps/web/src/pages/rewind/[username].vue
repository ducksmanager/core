<route lang="yaml">
meta:
  public: true
</route>

<template>
  <h5>
    <b>{{
      $t("Rewind DucksManager {year} de {username}", { year, username })
    }}</b>
  </h5>
  <RewindCards :year="year" :username="username" />
</template>

<script setup lang="ts">
const route = useRoute<"/rewind/[username]">();
const username = computed(() => route.params.username);
const year = useRewindYear();
</script>
