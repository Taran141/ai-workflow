import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { SharedModule } from "../../shared/shared.module";
import { LiveKitCallComponent, TrackDirective } from "./livekit-call.component";
import { MeetingsComponent } from "./meetings.component";

const routes: Routes = [{ path: "", component: MeetingsComponent }];

@NgModule({
  declarations: [MeetingsComponent, LiveKitCallComponent, TrackDirective],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class MeetingsModule {}
