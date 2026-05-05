import { Colors } from './colors';

export type BankId =
  | 'td'
  | 'rbc'
  | 'cibc'
  | 'bmo'
  | 'scotiabank'
  | 'capital_one'
  | 'national'
  | 'desjardins'
  | 'hsbc'
  | 'tangerine'
  | 'simplii';

export interface BankConfig {
  id: BankId;
  name: string;
  shortName: string;
  /** 2–4 character label optimised for the BankLogo tile. No punctuation. */
  tileLabel: string;
  color: string;
  urlScheme: string;
  flinksInstitution: string;
  defaultApr: number;
  /** Public domain — kept for future Flinks asset feed; not used in tile rendering. */
  domain: string;
}

export const Banks: Record<BankId, BankConfig> = {
  td:          { id: 'td',          name: 'TD Bank',              shortName: 'TD',      tileLabel: 'TD',   color: Colors.banks.td,          urlScheme: 'tdcanada://',           flinksInstitution: 'TD',                defaultApr: 20.99, domain: 'td.com' },
  rbc:         { id: 'rbc',         name: 'RBC Royal Bank',       shortName: 'RBC',     tileLabel: 'RBC',  color: Colors.banks.rbc,         urlScheme: 'rbcmobile://',          flinksInstitution: 'RBC',               defaultApr: 20.99, domain: 'rbc.com' },
  cibc:        { id: 'cibc',        name: 'CIBC',                 shortName: 'CIBC',    tileLabel: 'CIBC', color: Colors.banks.cibc,        urlScheme: 'cibcbanking://',        flinksInstitution: 'CIBC',              defaultApr: 20.99, domain: 'cibc.com' },
  bmo:         { id: 'bmo',         name: 'BMO Bank of Montreal', shortName: 'BMO',     tileLabel: 'BMO',  color: Colors.banks.bmo,         urlScheme: 'bmodigitalbanking://',  flinksInstitution: 'BMO',               defaultApr: 20.99, domain: 'bmo.com' },
  scotiabank:  { id: 'scotiabank',  name: 'Scotiabank',           shortName: 'Scotia',  tileLabel: 'SB',   color: Colors.banks.scotiabank,  urlScheme: 'scotiabank://',         flinksInstitution: 'Scotiabank',        defaultApr: 22.99, domain: 'scotiabank.com' },
  capital_one: { id: 'capital_one', name: 'Capital One',          shortName: 'Cap One', tileLabel: 'C1',   color: Colors.banks.capital_one, urlScheme: 'capitalone://',         flinksInstitution: 'CapitalOne',        defaultApr: 22.99, domain: 'capitalone.com' },
  national:    { id: 'national',    name: 'National Bank',        shortName: 'NBC',     tileLabel: 'NBC',  color: Colors.banks.national,    urlScheme: 'nbc://',                flinksInstitution: 'NationalBank',      defaultApr: 20.99, domain: 'nbc.ca' },
  desjardins:  { id: 'desjardins',  name: 'Desjardins',           shortName: 'Desj.',   tileLabel: 'DSJ',  color: Colors.banks.desjardins,  urlScheme: 'desjardins://',         flinksInstitution: 'Desjardins',        defaultApr: 20.99, domain: 'desjardins.com' },
  hsbc:        { id: 'hsbc',        name: 'HSBC Canada',          shortName: 'HSBC',    tileLabel: 'HSBC', color: Colors.banks.hsbc,        urlScheme: 'hsbcca://',             flinksInstitution: 'HSBC',              defaultApr: 19.99, domain: 'hsbc.ca' },
  tangerine:   { id: 'tangerine',   name: 'Tangerine',            shortName: 'Tang.',   tileLabel: 'TG',   color: Colors.banks.tangerine,   urlScheme: 'tangerine://',          flinksInstitution: 'Tangerine',         defaultApr: 19.95, domain: 'tangerine.ca' },
  simplii:     { id: 'simplii',     name: 'Simplii Financial',    shortName: 'Simplii', tileLabel: 'SP',   color: Colors.banks.simplii,     urlScheme: 'simplii://',            flinksInstitution: 'SimpliiFinancial',  defaultApr: 19.99, domain: 'simplii.com' },
};

export const BIG_SIX: BankId[] = ['td', 'rbc', 'cibc', 'bmo', 'scotiabank', 'national'];

export function getBankConfig(institution: string): BankConfig | undefined {
  const key = institution.toLowerCase().replace(/\s/g, '_') as BankId;
  return Banks[key] ?? Object.values(Banks).find(
    (b) => b.flinksInstitution.toLowerCase() === institution.toLowerCase()
  );
}
