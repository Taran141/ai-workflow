import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { MatSnackBar } from "@angular/material/snack-bar";
import { ErrorInterceptor } from "./error.interceptor";

describe("ErrorInterceptor", () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(() => {
    snackBar = jasmine.createSpyObj<MatSnackBar>("MatSnackBar", ["open"]);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it("shows the server's message for failed requests and passes the error on", () => {
    let receivedStatus = 0;
    http.get("/api/workflows/1").subscribe({ error: (error) => (receivedStatus = error.status) });
    httpTesting.expectOne("/api/workflows/1").flush({ message: "Workflow not found" }, { status: 404, statusText: "Not Found" });

    expect(receivedStatus).toBe(404);
    expect(snackBar.open).toHaveBeenCalledWith("Workflow not found", "Dismiss", jasmine.any(Object));
  });

  it("does not repeat errors that the sign-in forms show themselves", () => {
    const fail = (url: string) => {
      http.post(url, {}).subscribe({ error: () => undefined });
      httpTesting.expectOne(url).flush({ message: "Too many requests" }, { status: 429, statusText: "Too Many Requests" });
    };
    fail("/api/auth/login");
    expect(snackBar.open).not.toHaveBeenCalled();
    fail("/api/auth/resend-verification");
    expect(snackBar.open).toHaveBeenCalledTimes(1);
  });

  it("leaves 401s to the auth interceptor and the sign-in forms", () => {
    http.get("/api/workflows").subscribe({ error: () => undefined });
    httpTesting.expectOne("/api/workflows").flush({ message: "Invalid token" }, { status: 401, statusText: "Unauthorized" });

    expect(snackBar.open).not.toHaveBeenCalled();
  });
});
