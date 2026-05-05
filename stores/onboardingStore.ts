import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BankId } from '@/constants/banks';

export type { BankId };

export type GoalId =
  | 'pay_smarter'
  | 'protect_points'
  | 'build_credit'
  | 'grow_wealth'
  | 'save_money'
  | 'all';

interface OnboardingState {
  selectedGoals: GoalId[];
  detectedBanks: BankId[];
  selectedBanks: BankId[];
  phone: string;
  fullName: string;
  /** First name pre-fill from Flinks Identity (after bank connect). */
  flinksFirstName?: string | null;
  flinksLastName?: string | null;
  hasSeenSplash: boolean;
  setProfilePrefill: (prefill: { first_name: string | null; last_name: string | null }) => void;
  setGoals: (goals: GoalId[]) => void;
  setDetectedBanks: (banks: BankId[]) => void;
  toggleBank: (bank: BankId) => void;
  setPhone: (phone: string) => void;
  setFullName: (name: string) => void;
  markSplashSeen: () => void;
  loadFromStorage: () => Promise<void>;
  persistGoals: (goals: GoalId[]) => Promise<void>;
}

const STORAGE_KEYS = {
  goals: '@klar_goals',
  hasSeenSplash: '@klar_splash_seen',
};

export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  selectedGoals: ['pay_smarter', 'protect_points'],
  detectedBanks: [],
  selectedBanks: [],
  phone: '',
  fullName: '',
  hasSeenSplash: false,

  setGoals: (goals) => set({ selectedGoals: goals }),

  setDetectedBanks: (banks) =>
    set({ detectedBanks: banks, selectedBanks: banks }),

  toggleBank: (bank) => {
    const { selectedBanks } = get();
    set({
      selectedBanks: selectedBanks.includes(bank)
        ? selectedBanks.filter((b) => b !== bank)
        : [...selectedBanks, bank],
    });
  },

  setPhone: (phone) => set({ phone }),
  setFullName: (name) => set({ fullName: name }),

  setProfilePrefill: (p) => set({ flinksFirstName: p.first_name, flinksLastName: p.last_name }),

  markSplashSeen: () => {
    set({ hasSeenSplash: true });
    AsyncStorage.setItem(STORAGE_KEYS.hasSeenSplash, 'true');
  },

  loadFromStorage: async () => {
    const [goals, splash] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.goals),
      AsyncStorage.getItem(STORAGE_KEYS.hasSeenSplash),
    ]);
    if (goals) set({ selectedGoals: JSON.parse(goals) });
    if (splash) set({ hasSeenSplash: true });
  },

  persistGoals: async (goals) => {
    set({ selectedGoals: goals });
    await AsyncStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(goals));
  },
}));
