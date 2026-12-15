import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
    title: 'MedScan — Iniciar sesión',
  },
  {
    path: 'escaner',
    canActivate: [authGuard, roleGuard('PACIENTE')],
    loadComponent: () => import('./features/escaner/escaner').then((m) => m.Escaner),
    title: 'MedScan — Escáner de Recetas',
  },
  {
    path: 'cronograma',
    canActivate: [authGuard, roleGuard('PACIENTE')],
    loadComponent: () => import('./features/cronograma/cronograma').then((m) => m.Cronograma),
    title: 'MedScan — Cronograma Diario de Tomas',
  },
  {
    path: 'recetas',
    canActivate: [authGuard, roleGuard('PACIENTE')],
    loadComponent: () => import('./features/recetas/historial-recetas').then((m) => m.HistorialRecetas),
    title: 'MedScan — Mis Recetas y Calendario',
  },
  {
    path: 'perfil',
    canActivate: [authGuard, roleGuard('PACIENTE')],
    loadComponent: () => import('./features/perfil/perfil-clinico').then((m) => m.PerfilClinico),
    title: 'MedScan — Mi Perfil de Salud',
  },
  {
    path: 'cuidador',
    canActivate: [authGuard, roleGuard('CUIDADOR')],
    loadComponent: () => import('./features/cuidador/panel-cuidador').then((m) => m.PanelCuidador),
    title: 'MedScan — Panel del Cuidador Familiar',
  },
  {
    path: 'catalogo',
    canActivate: [authGuard],
    loadComponent: () => import('./features/catalogo/catalogo-consulta').then((m) => m.CatalogoConsulta),
    title: 'MedScan — Guía de Medicamentos',
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'login',
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
