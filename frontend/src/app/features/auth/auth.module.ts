import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { guestGuard } from "../../core/guards/guest.guard";
import { SharedModule } from "../../shared/shared.module";
import { ForgotPasswordComponent } from "./forgot-password.component";
import { LoginComponent } from "./login.component";
import { RegisterComponent } from "./register.component";
import { ResetPasswordComponent } from "./reset-password.component";
import { VerifyEmailComponent } from "./verify-email.component";

const routes: Routes = [
  { path: "login", component: LoginComponent, canActivate: [guestGuard] },
  { path: "register", component: RegisterComponent, canActivate: [guestGuard] },
  { path: "forgot-password", component: ForgotPasswordComponent },
  { path: "reset-password", component: ResetPasswordComponent },
  { path: "verify-email", component: VerifyEmailComponent }
];

@NgModule({
  declarations: [LoginComponent, RegisterComponent, ForgotPasswordComponent, ResetPasswordComponent, VerifyEmailComponent],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class AuthModule {}

