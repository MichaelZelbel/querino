// The four category tabs (Prompts, Skills, Workflows, Prompt Kits) on Discover and on a profile.
// On a phone they used to be one fixed-width row: "Prompt Kits" ran past the right edge or the
// labels printed over each other. Now the four share the width in equal columns, the icon sits
// above its label and a long label wraps; from the `sm` breakpoint they are one row as before.
export const CATEGORY_TABS_LIST = "grid h-auto w-full grid-cols-4 sm:h-10";
export const CATEGORY_TAB =
  "min-w-0 flex-col gap-1 whitespace-normal px-1 text-center text-xs leading-tight sm:flex-row sm:gap-2 sm:whitespace-nowrap sm:px-3 sm:text-sm";
