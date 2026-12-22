import { useState, useCallback, useRef } from "react";
import { authAPI } from "../services/api";
import { AuthContext } from "./authContextValue";

const TOKEN_KEY = "qa_token";
const USER_KEY = "qa_user";

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [logoutWarning, setLogoutWarning] = useState(null);
  const pendingLogout = useRef(null);
  const [user, setUser] = useState(() => {
    const stored = localStorage.getItem(USER_KEY);
    return stored ? JSON.parse(stored) : null;
  });

  const login = useCallback(async (email, password) => {
    const data = await authAPI.login(email, password);

    if (!data.token) {
      throw new Error(data.error || "Erro ao fazer login");
    }

    localStorage.setItem(TOKEN_KEY, data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    pendingLogout.current = null;
    setToken(data.token);
    setLogoutWarning(null);
    setUser(data.user);

    return data;
  }, []);

  const logout = useCallback(async () => {
    if (!token || pendingLogout.current === token) return;
    pendingLogout.current = token;
    let warning = null;
    try {
      await authAPI.logout(token);
    } catch {
      warning = "Sessão local encerrada, mas não foi possível confirmar a revogação no servidor.";
    }

    if (pendingLogout.current !== token) return;
    pendingLogout.current = null;
    // Outra aba pode ter gravado uma sessão independente durante a requisição.
    if (localStorage.getItem(TOKEN_KEY) === token) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
    setToken(null);
    setUser(null);
    setLogoutWarning(warning);
  }, [token]);

  return (
    <AuthContext.Provider value={{ token, user, login, logout, logoutWarning, isAuthenticated: !!token }}>
      {children}
    </AuthContext.Provider>
  );
}
