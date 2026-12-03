import { User } from "../app/core/models/auth.models";

export const testUser = (overrides: Partial<User> = {}): User => ({
  _id: "64b000000000000000000001",
  name: "Test User",
  email: "test@example.com",
  role: "user",
  ...overrides
});
