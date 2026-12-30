import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

interface TokenState {
  token: string;
  setToken: (newToken: string) => void;
  clearToken: () => void;
}

const useTokenStore = create<TokenState>()(
  persist(
    (set) => ({
      token: "",
      setToken: (newToken: string) => set({ token: newToken }),
      clearToken: () => set({ token: "" }),
    }),
    {
      name: "token-storage",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        token: state.token,
      }),
    },
  ),
);

// Keep the roster and identity in the same tab as their token. A tab that
// already had a session before this update can still recover on refresh.
function roomSessionStorage(key: string) {
  if (useTokenStore.getState().token && sessionStorage.getItem(key) === null) {
    const previous = localStorage.getItem(key);
    if (previous) sessionStorage.setItem(key, previous);
  }
  return sessionStorage;
}

export { useTokenStore, roomSessionStorage };
