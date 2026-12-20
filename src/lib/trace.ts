import { siteUrl } from "./site";

/* Single source for the public TRACE product and its GitHub references.
   Source and app distribution are separate channels: the beta tag provides
   source code, while only v0.1.0 has published application assets. */
export const TRACE_NAME = "TRACE by Ephemora";
export const TRACE_PRODUCT_VERSION = "0.1.1-beta.1";
export const TRACE_SOURCE_TAG = `v${TRACE_PRODUCT_VERSION}`;
export const TRACE_SOURCE_COMMIT = "7cf1ce31e49eaa4fd670681e875434e5fdc64ed2";
export const TRACE_REPOSITORY_URL = "https://github.com/Ephemora/Trace";
export const TRACE_SOURCE_URL = `${TRACE_REPOSITORY_URL}/tree/${TRACE_SOURCE_COMMIT}`;
export const TRACE_SOURCE_ARCHIVE_URL = `${TRACE_REPOSITORY_URL}/archive/${TRACE_SOURCE_COMMIT}.tar.gz`;

/* Do not point app downloads at the beta tag: it has no published release
   assets. The existing DMG, AppImage and Windows assets belong to v0.1.0. */
const TRACE_APP_RELEASE_VERSION = "0.1.0";
export const TRACE_RELEASE_TAG = `v${TRACE_APP_RELEASE_VERSION}`;
export const TRACE_RELEASE_URL = `${TRACE_REPOSITORY_URL}/releases/tag/${TRACE_RELEASE_TAG}`;

export const TRACE_PRODUCT_STATUS = `Public beta · source ${TRACE_PRODUCT_VERSION} · app assets ${TRACE_RELEASE_TAG}`;
export const TRACE_BETA_APP_STATUS = "Beta app bundles are not published yet.";

/* Documentation follows the beta source tag, not the older app release. */
export const TRACE_LICENSE_URL = `${TRACE_REPOSITORY_URL}/blob/${TRACE_SOURCE_TAG}/LICENSE.md`;
export const TRACE_SECURITY_URL = `${TRACE_REPOSITORY_URL}/blob/${TRACE_SOURCE_TAG}/SECURITY.md`;
export const TRACE_SUPPORT_URL = `${TRACE_REPOSITORY_URL}/blob/${TRACE_SOURCE_TAG}/SUPPORT.md`;

export const TRACE_SOCIAL_PREVIEW_ALT = "TRACE by Ephemora — know what affects your software";
export const TRACE_SOCIAL_PREVIEW_URL = siteUrl("social-preview.png");
/* Used only after this same file has been pushed to the Trace repository's
   main branch and GitHub's Repository → Settings → General → Social preview
   has been configured separately. The website itself uses the local URL above. */
export const TRACE_GITHUB_SOCIAL_PREVIEW_URL =
  "https://raw.githubusercontent.com/Ephemora/Trace/main/public/social-preview.png";

export const TRACE_PRIVACY_SUMMARY =
  "Project data is stored locally. Network access occurs only to enabled sources and endpoints; optional AI or network endpoints may receive data when explicitly enabled.";
export const TRACE_LICENSE_SUMMARY =
  "Source-available under FSL-1.1-ALv2; not an OSI-approved open-source license.";
export const TRACE_CONTACT_STATUS = "Security/support contact: to be confirmed";
