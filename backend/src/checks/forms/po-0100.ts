// OJA form PO-0100: Petition for an Order for Protection and Request for a Hearing (Filed by Person Seeking Protection).
//
// Source: https://www.in.gov/courts/iocs/publications/po-forms/ lists PO-0100 as created 07.01.02, revised 07.01.26.
// PDF: https://www.in.gov/dA/4871ef7848/center-bb-po-form-po-0100.pdf (each page footer: "OJA-PO-0100 Approved 07/02",
// "Rev. by OJA. 07/2026"). Labels and check-line text below are copied from that PDF's text, not from memory.
// The form is adopted by the Office of Judicial Administration under IC 34-26-5-3 (corpus rule IC34265).
//
// Fields left out on purpose:
// - Case number: the clerk assigns it, so a blank is expected on a new petition.
// - Court name: printed mid-line after "STATE OF INDIANA )", so the label cannot be found reliably.
// - Item 4 (other cases): the existing checklist item po_other_cases already covers it.
// - Signature: the statewide signature check covers it; "PETITIONER (Signature)" shares its line with the date.
import type { FormDef } from "./types.js";

const selfRepresented = (p: { filer_type: string }) => p.filer_type === "self_represented";

export const PO_0100: FormDef = {
  id: "po_0100",
  title: "Form PO-0100",
  source_url: "https://www.in.gov/courts/iocs/publications/po-forms/",
  effective_date: "2026-07-01",
  verification_note:
    "Field labels copied by Claude from the official PO-0100 PDF (Rev. by OJA 07/2026) on 2026-12-04. Not yet checked by a person: the client must confirm before relying on it (open question #7).",
  rule_ids: ["IC34265"],
  applies: (p) => p.protection_order && !/ON BEHALF OF A CHILD/i.test(p.title),
  footer: /^(OJA-PO-0100 Approved|Rev\. by OJA\.|\d{1,2}$)/,
  fields: [
    { id: "county", label: "County", printed: ["COUNTY OF"] },
    { id: "petitioner", label: "Petitioner name (caption)", printed: ["Petitioner (Your Name)"], position: "above" },
    { id: "respondent", label: "Respondent name (caption)", printed: ["Respondent (Person to be Restrained)"], position: "above" },
    {
      id: "basis",
      kind: "choice",
      label: "Item 1: why the petition is filed",
      options: [
        "I am or have been a victim of domestic or family violence",
        "I am or have been a victim of a sex offense",
        "I am or have been a victim of stalking",
        "I am or have been a victim of repeated acts of harassment",
      ],
    },
    {
      id: "relationship",
      kind: "choice",
      label: "Item 2: Respondent's relationship to the petitioner",
      options: [
        "the Respondent is my spouse",
        "the Respondent used to be my spouse",
        "the Respondent and I resided together in an intimate relationship",
        "the Respondent and I have a child in common",
        "the Respondent and I are dating, or have dated, each other",
        "the Respondent and I are, or have been, engaged in a sexual",
        "the Respondent and I are related by blood or adoption",
        "the Respondent and I are, or used to be, related by marriage",
        "the Respondent is, or used to be, my guardian",
        "the Respondent is, or used to be, my ward",
        "the Respondent is, or used to be, my custodian",
        "the Respondent is, or used to be, my foster parent",
        "I am a minor child of a person in one of the types of relationships",
        "I have adopted the child of the respondent",
        "I am the victim of a sex or violent offense committed by the",
        "the Respondent has committed stalking against me",
        "the Respondent has committed a sex offense against me",
        "the Respondent has committed repeated acts of harassment against me",
      ],
    },
    { id: "respondent_age", label: "Item 3: Respondent's age", printed: ["How old is the Respondent?"], ignore: ["years old"] },
    {
      id: "venue",
      kind: "choice",
      label: "Item 5: why the case is filed in this county",
      options: [
        "the Respondent lives in this county",
        "the incident(s) of domestic or family violence, stalking, sex",
        "I live in this county",
      ],
    },
    {
      id: "mailing_address",
      label: "Item 6: public mailing address",
      printed: ["If you are not represented by an attorney, fill in your public mailing address:"],
      applies: selfRepresented,
    },
    {
      id: "acts",
      kind: "choice",
      label: "Item 7: acts the Respondent committed",
      options: [
        "the Respondent attempted to cause physical harm to me",
        "the Respondent threatened to cause physical harm to me",
        "the Respondent did cause physical harm to me",
        "the Respondent placed me in fear of physical harm",
        "the Respondent caused me to involuntarily engage in sexual activity by",
        "the Respondent committed stalking against me",
        "the Respondent committed a sex offense against me",
        "the Respondent committed an act of animal cruelty by beating, torturing,",
        "the Respondent committed repeated acts of harassment against me",
      ],
    },
    { id: "incident_date", label: "Item 8: date of incident 1", printed: ["Date of Incident #1:"] },
    { id: "incident_place", label: "Item 8: place of incident 1", printed: ["Place of Incident:"] },
    { id: "incident_description", label: "Item 8: description of incident 1", printed: ["Description of Incident:"] },
    { id: "incident_people", label: "Item 8: people present at incident 1", printed: ["must include your own name if you were present:"] },
    {
      id: "relief",
      kind: "choice",
      label: "Item 9: relief requested",
      options: [
        "Prohibit the Respondent from committing, or threatening to commit, acts of",
        "Prohibit a Respondent from using a tracking device",
        "Prohibit the Respondent from harassing, annoying, telephoning, contacting,",
        "Order the Respondent to stay away from my residence, school, place of",
        "Order that this Order of Protection be effective indefinitely as authorized by",
        "Order the Respondent to stay away from the following location(s) frequented",
        "Evict the Respondent from my residence, which is located at:",
        "Order the Respondent to give me the possession and use of the following:",
        "Prohibit Respondent from removing, transferring, injuring, concealing,",
        "Order that I will have the exclusive possession, care, custody, or control",
        "Order the following additional relief necessary to provide for my safety and",
        "Specify the arrangements for parenting time with our minor child(ren)",
        "Require that parenting time be supervised by a third party",
        "Deny the Respondent parenting time",
        "Order the Respondent to pay my attorney fees",
        "Order the Respondent to pay rent for my residence",
        "Order the Respondent to make payment on a mortgage for my residence",
        "Order the Respondent to pay child support for our minor child(ren)",
        "Order the Respondent to pay support/maintenance for me",
        "Order the Respondent to reimburse me for expenses related",
        "Prohibit the Respondent from using or possessing a firearm, ammunition, or",
        "Order the Respondent to surrender the following firearm(s), ammunition, or",
        "Order a wireless service provider to transfer to me the right to continued use",
      ],
    },
    { id: "pages_attached", label: "Item 10: number of pages attached", printed: ["Number of pages attached:"] },
    { id: "date", label: "Date signed", printed: ["DATE:"] },
    { id: "printed_name", label: "Petitioner printed name (signature block)", printed: ["PETITIONER (Type or print name)"], position: "above" },
  ],
};
