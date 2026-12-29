export interface User {
  _id: string;
  name: string;
  /** Missing for other people unless you are an admin. */
  email?: string;
  phone?: string;
  role: "admin" | "user";
  emailVerified?: boolean;
}

export interface AuthResponse {
  user: User;
  token: string;
}
