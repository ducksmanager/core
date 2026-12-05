<template>
  <ion-app>
    <ion-progress-bar v-if="bundleDownloadProgress" :value="bundleDownloadProgress"></ion-progress-bar>
    <OfflineBanner v-if="isOfflineMode === 'offline_no_cache'" />

    <ion-router-outlet
      v-if="['/login', '/signup', '/test', '/forgot'].includes(route.path)"
      id="main-content"
      :style="{ 'margin-top': `${offlineBannerHeight}px` }"
      :class="{ 'greyed-out': bundleDownloadProgress !== undefined }"
    />
    <AppWithPersistedData v-else-if="socket" />
  </ion-app>
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import type { Storage as IonicStorage } from '@ionic/storage';
import type { SocketCacheStorage } from 'socket-call-client';

import OfflineBanner from './components/OfflineBanner.vue';
import { app } from './stores/app';
import { socketInjectionKey as dmSocketInjectionKey } from '~web/src/composables/useDmSocket';
import { collection } from '~web/src/stores/collection';
import AppWithPersistedData from './views/AppWithPersistedData.vue';

import namespaces from '~dm-services/namespaces';
import { useBackButton } from '@ionic/vue';

const storage = injectLocal<IonicStorage>('storage')!;

const appStore = app();
const { isOfflineMode, token, socket, offlineBannerHeight, isCameraPreviewShown } = storeToRefs(appStore);

watch(isCameraPreviewShown, (active) => {
  document.body.classList.toggle('camera-preview-active', active);
  document.querySelector('ion-app')?.classList.toggle('camera-preview-active', active);
});
console.log('token after storeToRefs', token.value);

const route = useRoute();
const router = useRouter();

const bundleDownloadProgress = ref<number>();
const previousRoute = ref<string>();

router.beforeEach((_, from) => {
  previousRoute.value = from.path;
});

const cacheStorage: SocketCacheStorage = {
  getItem: async (key) => {
    const item = await storage.get(key);
    return item ? JSON.parse(item) : null;
  },
  setItem: (key, entry) => storage.set(key, JSON.stringify(entry)),
  removeItem: (key) => storage.remove(key),
};

// `onConnectError` runs from a socket callback with no component context, where
// creating the collection store would fail to `inject` its socket. The store only
// exists once the user is past login, so treat "not created" as "nothing cached".
const hasCachedCollection = () =>
  getActivePinia()?.state.value.collection !== undefined && Boolean(collection().issues);

const assignSocket = () => {
  const session = {
    getToken: async () => token.value,
    clearSession: () => {
      token.value = null;
      storage.clear();
      router.push('/logout');
    },
    sessionExists: async () => token.value !== undefined,
  };

  socket.value = useDmSocket({
    cacheStorage,
    onConnected: () => {
      isOfflineMode.value = false;
    },
    onConnectError: (e, namespace) => {
      if (
        namespace === namespaces.COLLECTION &&
        [/jwt expired/, /invalid signature/].some((regex) => regex.test(e.message))
      ) {
        session.clearSession();
      } else if (!hasCachedCollection()) {
        isOfflineMode.value = 'offline_no_cache';
      } else {
        isOfflineMode.value = true;
      }
    },
    session,
  });

  getCurrentInstance()!.appContext.app.provide(dmSocketInjectionKey, socket.value);
};

const updateBundle = async () => {
  try {
    const currentBundleVersion = (await CapacitorUpdater.current())?.bundle.version;
    // The updater's native version is compiled into the shell, and capgo keeps its major in step with Capacitor's.
    const nativeCapacitorMajor = Capacitor.isNativePlatform()
      ? parseInt((await CapacitorUpdater.getPluginVersion()).version)
      : undefined;
    const bundle = await socket.value!.app.getBundleUrl({ version: currentBundleVersion, nativeCapacitorMajor });
    console.info('Latest bundle', bundle);
    if (Capacitor.isNativePlatform() && 'url' in bundle && bundle.url) {
      CapacitorUpdater.addListener('download', ({ percent }) => {
        bundleDownloadProgress.value = percent / 100;
      });
      CapacitorUpdater.addListener('downloadFailed', () => {
        bundleDownloadProgress.value = undefined;
      });
      CapacitorUpdater.addListener('updateFailed', () => {
        bundleDownloadProgress.value = undefined;
      });
      const bundleInfo = await CapacitorUpdater.download(bundle);
      await CapacitorUpdater.set(bundleInfo);
    }
  } catch (e) {
    console.info('getBundleUrl failed', e);
    const { error, errorDetails } = e as unknown as { error: string; errorDetails: string };
    switch (error) {
      case 'Already up to date':
        console.info('Bundle is already up to date');
        break;
      default:
        console.warn(error, errorDetails);
    }
    bundleDownloadProgress.value = undefined;
  }
};

assignSocket();
updateBundle().finally(() => {
  watch(
    token,
    async () => {
      if (token.value === null && route.path !== '/login') {
        await router.push('/login');
      }
    },
    { immediate: true },
  );
});

useBackButton(5, (processNextHandler) => {
  if ([route.path, previousRoute.value].includes('/login')) {
    return;
  }
  processNextHandler();
});
</script>
