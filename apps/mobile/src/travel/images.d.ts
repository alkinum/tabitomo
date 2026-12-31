/** Metro assigns an asset-registry ID to static JPEG imports on native. */
declare module '*.jpg' {
  const source: number;
  export default source;
}
