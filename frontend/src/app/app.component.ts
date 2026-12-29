import { Component, OnInit } from "@angular/core";
import { MatSnackBar } from "@angular/material/snack-bar";
import { AuthStateService } from "./core/services/auth-state.service";
import { SocketService } from "./core/services/socket.service";

@Component({
  selector: "app-root",
  template: `<router-outlet></router-outlet>`
})
export class AppComponent implements OnInit {
  constructor(
    private readonly authState: AuthStateService,
    private readonly socketService: SocketService,
    private readonly snackBar: MatSnackBar
  ) {}

  ngOnInit() {
    this.authState.user$.subscribe((user) => {
      if (user) {
        this.socketService.connect();
      } else {
        this.socketService.disconnect();
      }
    });
    this.authState.roleChanged$.subscribe((role) => {
      const message = role === "admin" ? "You are now an admin." : "You no longer have admin rights.";
      this.snackBar.open(message, "Dismiss", { duration: 6000 });
    });
  }
}

