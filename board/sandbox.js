const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`
export const sandbox=code=>code.replace(/^(\s*<!doctype[^>]*>)?/i,'$1'+policy)
