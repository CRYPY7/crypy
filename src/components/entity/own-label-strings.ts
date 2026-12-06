export interface OwnLabelStrings {
  add: string;
  edit: string;
  save: string;
  cancel: string;
  remove: string;
  inputLabel: string;
  placeholder: string;
  local: string;
  /** {label} */
  lookalike: string;
  lookalikeText: string;
  book: string;
  errors: Record<"label" | "full" | "invalid", string>;
}
