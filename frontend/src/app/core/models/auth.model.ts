export type RolUsuario = 'PACIENTE' | 'CUIDADOR';

export interface UsuarioSesion {
  id: number;
  rol: RolUsuario;
  nombre: string;
  email: string;
  alergias: string[];
  condicionesCronicas: string[];
}

export interface RespuestaAuth {
  token: string;
  usuario: UsuarioSesion;
}

export interface SolicitudLogin {
  email: string;
  password: string;
}

export interface SolicitudRegistro {
  nombre: string;
  email: string;
  password: string;
  alergias?: string[];
  condicionesCronicas?: string[];
}

export interface ActualizarPerfilPayload {
  nombre?: string;
  alergias?: string[];
  condicionesCronicas?: string[];
}
