import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '@auth0/auth0-angular';
import type { Observable } from 'rxjs';
import {
  combineLatest,
  defer,
  distinctUntilChanged,
  EMPTY,
  finalize,
  map,
  of,
  shareReplay,
  skip,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';

import { AUTH_CONFIG } from '../providers';
import type { CurrentUser, OwnProfileUpdate } from '../types';
import { IdentityApiService } from './identity-api.service';

@Injectable({ providedIn: 'root' })
export class WarehouseAuthService {
  private readonly config = inject(AUTH_CONFIG);
  private readonly auth = inject(AuthService);
  private readonly identityApi = inject(IdentityApiService);
  private readonly identity = signal<CurrentUser | null>(null);
  private readonly sessionEnded = new Subject<void>();
  private sessionVersion = 0;
  private currentUserRequest$: Observable<CurrentUser> | null = null;

  readonly authenticated = toSignal(this.auth.isAuthenticated$, { initialValue: false });
  readonly loading = toSignal(this.auth.isLoading$, { initialValue: true });
  readonly error = toSignal(this.auth.error$, { initialValue: null });
  readonly user = toSignal(this.auth.user$, { initialValue: null });

  constructor() {
    combineLatest([this.auth.isAuthenticated$, this.auth.user$])
      .pipe(
        map(([authenticated, user]) => ({ authenticated, subject: user?.sub ?? null })),
        distinctUntilChanged(
          (previous, current) =>
            previous.authenticated === current.authenticated && previous.subject === current.subject,
        ),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.invalidateSession());
  }

  get currentUser(): CurrentUser | null {
    return this.identity();
  }

  set currentUser(user: CurrentUser | null) {
    this.identity.set(user);
  }

  login(returnTo = '/'): void {
    this.auth.loginWithRedirect({ appState: { target: returnTo } });
  }

  signup(): void {
    this.auth.loginWithRedirect({ authorizationParams: { screen_hint: 'signup' } });
  }

  logout(): void {
    this.invalidateSession();
    this.auth.logout({ logoutParams: { returnTo: this.config.authorizationParams?.['redirect_uri'] ?? '' } });
  }

  loadCurrentUser(): Observable<CurrentUser> {
    this.currentUser = null;

    return this.ensureCurrentUser();
  }

  ensureCurrentUser(): Observable<CurrentUser> {
    if (this.currentUser) {
      return of(this.currentUser);
    }

    const version = this.sessionVersion;
    this.currentUserRequest$ ??= defer(() => (version === this.sessionVersion ? this.fetchCurrentUser() : EMPTY)).pipe(
      takeUntil(this.sessionEnded),
      finalize(() => {
        if (version === this.sessionVersion) {
          this.currentUserRequest$ = null;
        }
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    return this.currentUserRequest$;
  }

  updateOwnProfile(payload: OwnProfileUpdate): Observable<CurrentUser> {
    const version = this.sessionVersion;

    return defer(() => (version === this.sessionVersion ? this.ensureCurrentUser() : EMPTY)).pipe(
      switchMap(current =>
        this.identityApi.updateOwnProfile(payload).pipe(
          map(profile => ({
            ...current,
            first_name: profile.first_name,
            last_name: profile.last_name,
            display_name: profile.display_name,
            email: profile.email,
            status: profile.status,
          })),
        ),
      ),
      takeUntil(this.sessionEnded),
      tap(user => (this.currentUser = user)),
    );
  }

  can(permission: string): boolean {
    return this.currentUser?.status === 'ACTIVE' && this.currentUser.permissions.includes(permission);
  }

  private invalidateSession(): void {
    this.sessionVersion += 1;
    this.currentUserRequest$ = null;
    this.currentUser = null;
    this.sessionEnded.next();
  }

  private fetchCurrentUser(): Observable<CurrentUser> {
    return this.identityApi.getCurrentUser().pipe(tap(user => (this.currentUser = user)));
  }
}
