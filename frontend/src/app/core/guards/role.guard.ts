import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { RolUsuario } from '../models/auth.model';
import { AuthService } from '../services/auth.service';

export function roleGuard(...rolesPermitidos: RolUsuario[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const rol = auth.usuario()?.rol;
    if (!rol) {
      return router.createUrlTree(['/login']);
    }
    if (rolesPermitidos.includes(rol)) {
      return true;
    }
    return router.createUrlTree([auth.rutaInicialPorRol()]);
  };
}
