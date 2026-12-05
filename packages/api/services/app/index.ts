import { existsSync, readFileSync } from "fs";
import { useSocketEvents } from "socket-call-server";
import { ev } from "socket-call-server/valibot";
import * as v from "valibot";

import namespaces from "../namespaces";

type AppInfos = {
  version: string;
  nativeCapacitorMajor?: number;
};

// Native builds that don't report their Capacitor major, and bundles named before it was tracked, are all Capacitor 8.
const LEGACY_CAPACITOR_MAJOR = 8;

export const getUpdateFileUrl = async (appInfos?: AppInfos) => {
  const fileName = import.meta.dirname + "/latest-whattheduck-bundle.txt";
  if (existsSync(fileName)) {
    const mostRecentBundleUrl = readFileSync(fileName).toString().trim();

    const version = mostRecentBundleUrl.match(/(?<=bundle-).+(?=.zip)/)![0];
    const bundleCapacitorMajor = Number(
      mostRecentBundleUrl.match(/(?<=-cap)\d+(?=-bundle-)/)?.[0] ??
        LEGACY_CAPACITOR_MAJOR,
    );

    if (
      appInfos &&
      (appInfos.nativeCapacitorMajor ?? LEGACY_CAPACITOR_MAJOR) !==
        bundleCapacitorMajor
    ) {
      return {
        error: "No compatible bundle",
        errorDetails: `Bundle requires Capacitor ${bundleCapacitorMajor}`,
      } as const;
    }

    if (
      appInfos &&
      (appInfos.version === "builtin" || appInfos.version < version)
    ) {
      return {
        version,
        url: mostRecentBundleUrl,
      };
    } else {
      return { error: "Already up to date" } as const;
    }
  } else {
    return { error: "Not found", errorDetails: fileName } as const;
  }
};

const listenEvents = () => ({
  getBundleUrl: ev(
    v.optional(
      v.object({
        version: v.string(),
        nativeCapacitorMajor: v.optional(v.number()),
      }),
    ),
  )((appInfos) => getUpdateFileUrl(appInfos)),
});

export const { client, server } = useSocketEvents<typeof listenEvents>(
  namespaces.APP,
  {
    listenEvents,
    middlewares: [],
  },
);

export type ClientEvents = (typeof client)["emitEvents"];
