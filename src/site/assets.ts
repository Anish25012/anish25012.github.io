type Versions = Readonly<Record<string, string>>;

// Vite supplies the same per-file hashes used to rewrite static HTML and CSS.
declare const __ASSET_VERSIONS__: Versions;

export function versioned(url: string, versions: Versions = __ASSET_VERSIONS__): string {
  const [path] = url.split(/[?#]/, 1);
  if (!Object.hasOwn(versions, path)) return url;

  const [address, ...fragment] = url.split('#');
  const version = `v=${versions[path]}`;
  const updated = /[?&]v=/.test(address)
    ? address.replace(/([?&])v=[^&]*/, `$1${version}`)
    : address + (address.includes('?') ? '&' : '?') + version;
  return [updated, ...fragment].join('#');
}

/** Match root-relative URLs in attributes, srcsets and CSS url(), leaving other origins alone. */
export function rewriteAssetUrls(text: string, versions: Versions): string {
  return text.replace(
    /(^|["'(=\s,])(\/(?:hero|fonts)\/[^\s"'()<>,]+)/g,
    (_, prefix, url) => prefix + versioned(url, versions),
  );
}
