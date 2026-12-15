/**
 * Doctor page features held back for a later version (the user, 15 Dec 2026):
 * for now the page only updates visiting cards and locations, plus Add to
 * plan. These are switched off here, not removed: set one to true to bring
 * it back.
 */
export const DOCTOR_FEATURES = {
  addDoctor: false, // the Add doctor button beside the search box
  askToPlan: false, // "Ask to plan" in the selected doctors' ⋮ menu
  tagAction: false, // "Tag" in that menu
  inactivate: false, // "Inactivate" in that menu
  tagFilter: false, // the Tags tab in Filters and its "To confirm" chip (tag chips on cards still show)
  planCards: false, // the Doctors bar's To remove / To add / Fine cards, their counts and the speciality chips in it (16 Dec 2026)
};
