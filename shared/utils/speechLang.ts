/**
 * Language tag for dialect text (the Kajkavian of Potkalničko prigorje) in `lang` attributes.
 *
 * Kajkavian has no ISO 639 code of its own for the living dialect (`kjv` is the historical literary language), so
 * this is Croatian plus a BCP 47 private-use subtag: assistive technology that does not know the subtag falls back
 * to `hr` and still picks a Croatian voice, while the markup says honestly that the text is not standard Croatian.
 */
export const DIALECT_LANG = 'hr-x-kajk'

/** Standard Croatian, the language of the page itself. */
export const STANDARD_LANG = 'hr'
