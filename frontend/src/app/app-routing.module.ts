import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { authGuard } from "./core/guards/auth.guard";
import { ShellComponent } from "./shared/ui/shell.component";
import { MoreComponent } from "./shared/ui/more.component";

const routes: Routes = [
  {
    path: "auth",
    loadChildren: () => import("./features/auth/auth.module").then((m) => m.AuthModule)
  },
  {
    path: "",
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: "dashboard",
        loadChildren: () => import("./features/dashboard/dashboard.module").then((m) => m.DashboardModule)
      },
      {
        path: "workflows",
        loadChildren: () => import("./features/workflows/workflows.module").then((m) => m.WorkflowsModule)
      },
      {
        path: "meetings",
        loadChildren: () => import("./features/meetings/meetings.module").then((m) => m.MeetingsModule)
      },
      {
        path: "notifications",
        loadChildren: () => import("./features/notifications/notifications.module").then((m) => m.NotificationsModule)
      },
      {
        path: "users",
        loadChildren: () => import("./features/users/users.module").then((m) => m.UsersModule)
      },
      {
        path: "activity",
        loadChildren: () => import("./features/activity/activity.module").then((m) => m.ActivityModule)
      },
      { path: "more", component: MoreComponent },
      { path: "", pathMatch: "full", redirectTo: "dashboard" }
    ]
  },
  { path: "**", redirectTo: "/dashboard" }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: "enabled" })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
