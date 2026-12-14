# sga_cliente_admisiones_mf

Cliente para la gestión de admisiones, parte del Sistema de Gestión Académica. Este proyecto está desarrollado con Angular.

## Especificaciones Técnicas

### Requisitos

- [Node.js](https://nodejs.org/) 22 (definida en el archivo [`.nvmrc`](.nvmrc))
  - Angular 21 requiere Node `^20.19`, `^22.12` o `^24`. Con versiones anteriores (por ejemplo, Node 18) el proyecto no compila.
- npm (incluido con Node.js)
- Se recomienda [nvm](https://github.com/nvm-sh/nvm) para manejar varias versiones de Node.

#### Uso de la versión de Node con nvm

El repositorio incluye un archivo `.nvmrc` con la versión de Node que necesita el proyecto. Desde la raíz del repositorio:

```bash
# Instalar la versión indicada en .nvmrc (solo la primera vez)
nvm install

# Usar la versión indicada en .nvmrc en la terminal actual
nvm use

# Verificar
node -v
```

Si las dependencias se instalaron con otra versión de Node, reinstálalas después de cambiar de versión:

```bash
rm -rf node_modules
npm ci
```

### Tecnologías Implementadas y Versiones

- [Angular](https://angular.dev/) 21.2
  - Incluye Animations, Common, Compiler, Core, Forms, Platform-Browser, Platform-Browser-Dynamic, Router
- [Angular Material](https://material.angular.dev/) 21.2
- [ngx-translate](https://github.com/ngx-translate/core) 15.0.0
  - Incluye ngx-translate Http Loader
- [RxJS](https://rxjs.dev/guide/overview) ~7.8.0
- [Single-spa](https://single-spa.js.org/) 6.0.3
  - Incluye single-spa-angular
- [tslib](https://github.com/Microsoft/tslib) ^2.6.2
- [Zone.js](https://github.com/angular/angular/tree/master/packages/zone.js) ~0.15.1


### Variables de Entorno

```javascript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:4207/',
  API: {
    PROYECTO_ACADEMICO_CRUD: '',
    PARAMETRO_CRUD: '',
    PLANES_ESTUDIO_CRUD: '',
    ADMISIONES_MID: '',
  },
};

```
## Ejecución del Proyecto

Este proyecto es parte de una infraestructura de microfrontend implementada con la librería Single-SPA. Para ejecutarlo correctamente, es necesario levantar dos aplicaciones independientes: el **Root** y el **Core**.

### Root

El Root contiene la lógica de Single-SPA.

### Pasos para la Ejecución del Root

1. Clonar el repositorio del Root: 

    ```bash
    git clone https://github.com/udistrital/sga_cliente_root
    ```

2. Acceder al directorio del repositorio clonado:

    ```bash
    cd sga_cliente_root
    ```

3. Instalar las dependencias:

    ```bash
    npm install
    ```

4. Iniciar el Root:
    ```bash
    npm start
    ```


### Core

El Core contiene componentes generales que construyen el layout y administran aspectos como la autenticación.

#### Pasos para la Ejecución del Core

1. Clonar el repositorio del Core:

    ```bash
    git clone https://github.com/udistrital/core_mf_cliente
    ```

2. Acceder al directorio del repositorio clonado:

    ```bash
    cd core_mf_cliente
    ```

3. Instalar las dependencias:

    ```bash
    npm install
    ```

4. Iniciar el Core:

    ```bash
    npm start
    ```

### Ejecución de sga_cliente_admisiones_mf

Una vez que el Root y el Core estén en ejecución, se procede a clonar y ejecutar este proyecto.

#### Pasos para la Ejecución

1. Clonar este repositorio

    ```bash
    git clone git@github.com:udistrital/sga_cliente_admisiones_mf.git

    ||

    git clone https://github.com/udistrital/sga_cliente_admisiones_mf
    ```

2. Acceder al directorio del repositorio clonado:

    ```bash
    cd sga_cliente_admisiones_mf
    ```

3. Seleccionar la versión de Node del proyecto (ver [Requisitos](#requisitos)):

    ```bash
    nvm use
    ```

4. Instalar las dependencias:

    ```bash
    npm install
    ```

5. Iniciar el proyecto:

    ```bash
    npm start
    ```


Con estos pasos, se tendrán las partes mínimas necesarias para ejecutar el proyecto en un entorno local.


## Ejecución Dockerfile
```bash
# Does not apply
```
## Ejecución docker-compose
```bash
# Does not apply
```
## Ejecución Pruebas

Pruebas unitarias powered by Jest
```bash
# run unit test
npm run test
# Runt linter + unit test
npm run test:ui
```

## Estado CI

| Develop | Relese 0.0.1 | Master |
| -- | -- | -- |
| [![Build Status](https://hubci.portaloas.udistrital.edu.co/api/badges/udistrital/sga_cliente_admisiones_mf/status.svg?ref=refs/heads/develop)](https://hubci.portaloas.udistrital.edu.co/udistrital/sga_cliente_admisiones_mf) | [![Build Status](https://hubci.portaloas.udistrital.edu.co/api/badges/udistrital/sga_cliente_admisiones_mf/status.svg?ref=refs/heads/release/0.0.1)](https://hubci.portaloas.udistrital.edu.co/udistrital/sga_cliente_admisiones_mf) | Copied
[![Build Status](https://hubci.portaloas.udistrital.edu.co/api/badges/udistrital/sga_cliente_admisiones_mf/status.svg)](https://hubci.portaloas.udistrital.edu.co/udistrital/sga_cliente_admisiones_mf) |

## Licencia

[This file is part of sga_cliente_admisiones_mf.](LICENSE)

sga_cliente_admisiones_mf is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (atSara Sampaio your option) any later version.

sga_cliente_admisiones_mf is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with sga_cliente_admisiones_mf. If not, see https://www.gnu.org/licenses/.
