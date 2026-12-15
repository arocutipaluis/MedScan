import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const httpInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.obtenerToken();

  const peticion = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(peticion).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.includes('/auth/login')) {
        auth.cerrarSesion(false);
        router.navigateByUrl('/login');
      }

      const mensajeServidor =
        typeof err.error?.mensaje === 'string' ? err.error.mensaje : null;

      let mensajeFinal = mensajeServidor;
      if (!mensajeFinal) {
        if (err.status === 0) {
          mensajeFinal = 'Sin conexión con el servidor de MedScan.';
        } else if (err.status === 401) {
          mensajeFinal = 'Tu sesión expiró. Vuelve a iniciar sesión.';
        } else if (err.status === 403) {
          mensajeFinal = 'No tienes permisos suficientes para esta acción.';
        } else if (err.status >= 500) {
          mensajeFinal = 'Ocurrió un error interno en el servidor. Intenta nuevamente.';
        } else {
          mensajeFinal = 'No se pudo completar la solicitud.';
        }
      }

      const enriquecido = new HttpErrorResponse({
        error: { ...(typeof err.error === 'object' && err.error ? err.error : {}), mensaje: mensajeFinal },
        headers: err.headers,
        status: err.status,
        statusText: err.statusText,
        url: err.url || undefined,
      });

      return throwError(() => enriquecido);
    })
  );
};
