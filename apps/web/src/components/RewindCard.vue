<template>
  <article class="rewind-card">
    <h6>{{ title }}</h6>
    <img
      v-if="coverUrl && !hasCoverError"
      :src="COVERS_ROOT + coverUrl"
      :alt="headline"
      @error="hasCoverError = true"
    />
    <div class="value">{{ value }}</div>
    <div class="headline">{{ headline }}</div>
    <div v-if="detail">{{ detail }}</div>
  </article>
</template>

<script setup lang="ts">
const {
  title,
  value,
  headline,
  detail = undefined,
  coverUrl = undefined,
  colors,
} = defineProps<{
  title: string;
  value: string;
  headline: string;
  detail?: string;
  coverUrl?: string;
  colors: readonly [string, string];
}>();

const COVERS_ROOT =
  "https://res.cloudinary.com/dl7hskxab/image/upload/f_auto/inducks-covers/";

let hasCoverError = $ref(false);

const background = $computed(
  () => `linear-gradient(135deg, ${colors.join(", ")})`,
);
</script>

<style scoped lang="scss">
.rewind-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  aspect-ratio: 4 / 5;
  padding: 1.5rem;
  border-radius: 12px;
  background: v-bind(background);
  color: white;
  text-align: center;
  overflow-wrap: anywhere;
}

h6 {
  margin-bottom: auto;
}

img {
  max-width: 100%;
  height: 11rem;
  object-fit: contain;
}

.value {
  font-size: 2.5rem;
  font-weight: 800;
  line-height: 1.1;
}

.headline {
  font-weight: 600;
}

.rewind-card > :last-child {
  margin-bottom: auto;
}
</style>
