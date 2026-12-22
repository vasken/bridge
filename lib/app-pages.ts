/**
 * The app answers every address without a file name with the first page's file, as when the
 * phone reloads the app at /play. This runs before anything else and goes to the right file instead.
 */
export const PAGE_SCRIPT = `(function(){var l=location,p=l.pathname.replace(/\\/$/,"");if(p&&!/\\.html$/.test(p))l.replace(p+"/index.html"+l.search+l.hash)})()`;
