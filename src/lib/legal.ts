/**
 * Company details and versions for the terms of service and privacy policy.
 * Bump a version (to the date of the change) whenever its page changes in a way
 * that matters: new sign-ups record the version they agreed to.
 *
 * Both pages are drafts written for KAI-TEQ to take to a solicitor before
 * deposits or paid plans go live. They are not legal advice.
 */
export const COMPANY = {
  name: "KAI-TEQ Ltd",
  number: "17601437",
  /** Fill in the registered office as shown at Companies House. Until then the pages link to the register. */
  registeredOffice: "",
  email: "hello@kai-teq.com",
  /** ICO registration (data protection fee) number, once paid. Left out of the page until set. */
  icoNumber: "",
};

export const TERMS_VERSION = "2026-12-20";
export const PRIVACY_VERSION = "2026-12-19";
export const DPA_VERSION = "2026-12-19";

export const companiesHouseUrl = `https://find-and-update.company-information.service.gov.uk/company/${COMPANY.number}`;
