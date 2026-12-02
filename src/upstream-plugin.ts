import { App, PluginManifest } from "obsidian";

/**
 * Upstream plugin id of James Lynch's Note Refactor. Obsidian checks updates by
 * plugin id against community-plugins.json, so Note Refactor (Maintained) uses
 * its own id (`note-refactor-maintained`) to avoid update collisions while
 * preventing concurrent activation and migrating existing settings on first run.
 */
export const UPSTREAM_PLUGIN_ID = "note-refactor-obsidian";

interface AppWithPlugins {
  plugins?: {
    enabledPlugins?: Set<string>;
    manifests?: Record<string, PluginManifest | undefined>;
  };
}

function pluginManager(app: App): AppWithPlugins["plugins"] {
  return (app as unknown as AppWithPlugins).plugins;
}

/**
 * Returns true when the upstream Note Refactor plugin is both enabled and
 * present in the vault's plugin manifests.
 */
export function upstreamPluginEnabled(app: App, manifest: PluginManifest): boolean {
  if (manifest.id === UPSTREAM_PLUGIN_ID) return false;
  const plugins = pluginManager(app);
  return (
    plugins?.enabledPlugins?.has(UPSTREAM_PLUGIN_ID) === true &&
    plugins.manifests?.[UPSTREAM_PLUGIN_ID] !== undefined
  );
}

/**
 * Reads the upstream Note Refactor plugin's `data.json` from the same vault,
 * or returns null when absent or invalid.
 */
export async function readUpstreamSettings(
  app: App,
  manifest: PluginManifest,
): Promise<Record<string, unknown> | null> {
  if (manifest.id === UPSTREAM_PLUGIN_ID) return null;
  const dir =
    pluginManager(app)?.manifests?.[UPSTREAM_PLUGIN_ID]?.dir ??
    `${app.vault.configDir}/plugins/${UPSTREAM_PLUGIN_ID}`;
  const file = `${dir}/data.json`;
  try {
    if (!(await app.vault.adapter.exists(file))) return null;
    const data: unknown = JSON.parse(await app.vault.adapter.read(file));
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch (error) {
    console.error(`Note Refactor (Maintained): could not read ${file}.`, error);
    return null;
  }
}
