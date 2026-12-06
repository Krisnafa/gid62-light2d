/**
 * Light2DEngine v0.9 - Lightweight HTML5 Canvas Game Engine + Manual UI Control Placement
 * Fitur: Delta-Time Loop, Scene Manager, Entity System (Empty/Custom), Sprite Pixel/Image Data,
 * View Mode ("side-view" | "top-down"), Manual UI Placement (Button Left/Right/Jump & Joystick)
 * terhubung ke objek Player, Serialization (JSON/Export), Multi-Rotation, Pinch Zoom & Two-Finger Pan.
 */

class InputManager {
  constructor() {
    this.keys = {};
    this.touch = { left: false, right: false, jump: false };
    this.joystick = {
      active: false,
      x: 0,      // -1 sampai 1
      y: 0,      // -1 sampai 1
      angle: 0,  // derajat
      force: 0   // 0 sampai 1
    };

    window.addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });
  }

  isDown(code) {
    return !!this.keys[code];
  }

  setJoystickVector(nx, ny) {
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    const clampedMag = Math.min(1, mag);
    this.joystick.x = Number(nx.toFixed(3));
    this.joystick.y = Number(ny.toFixed(3));
    this.joystick.force = Number(clampedMag.toFixed(3));
    this.joystick.active = clampedMag > 0.04;
    if (this.joystick.active) {
      this.joystick.angle = Math.round((Math.atan2(ny, nx) * 180) / Math.PI);
    }
  }

  resetJoystick() {
    this.joystick.active = false;
    this.joystick.x = 0;
    this.joystick.y = 0;
    this.joystick.force = 0;
  }

  getMoveAxis() {
    let moveX = 0;
    let moveY = 0;

    if (this.isDown("ArrowLeft") || this.isDown("KeyA") || this.touch.left) moveX -= 1;
    if (this.isDown("ArrowRight") || this.isDown("KeyD") || this.touch.right) moveX += 1;
    if (this.isDown("ArrowUp") || this.isDown("KeyW")) moveY -= 1;
    if (this.isDown("ArrowDown") || this.isDown("KeyS")) moveY += 1;

    if (this.joystick.active) {
      if (Math.abs(this.joystick.x) > Math.abs(moveX)) moveX = this.joystick.x;
      if (Math.abs(this.joystick.y) > Math.abs(moveY)) moveY = this.joystick.y;
    }

    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    return { x: moveX, y: moveY };
  }
}

class Entity {
  constructor(name, x, y, w, h, options = {}) {
    this.id = options.id || "ent_" + Math.random().toString(36).slice(2, 8);
    this.name = name || "Empty_Object";
    this.x = Number(x) || 0;
    this.y = Number(y) || 0;
    this.w = Number(w) || 40;
    this.h = Number(h) || 40;
    this.rotation = Number(options.rotation) || 0;

    this.vx = 0;
    this.vy = 0;

    this.color = options.color || "#38bdf8";
    this.spriteData = options.spriteData || null;
    this._spriteImg = null;
    this._spriteSrc = null;

    this.tag = options.tag || "empty";
    this.behavior = options.behavior || "none"; // "none" | "player" | "coin" | "patrol" | "obstacle"
    this.isStatic = !!options.isStatic;
    this.isTrigger = !!options.isTrigger;
    this.useGravity = !!options.useGravity;
    this.speed = Number(options.speed) || 240;
    this.jumpForce = Number(options.jumpForce) || 500;

    this.grounded = false;
    this.destroyed = false;

    this._startX = this.x;
    this._startY = this.y;
    this._timer = Math.random() * Math.PI * 2;
    this._dir = 1;

    this._boundsCache = { x: this.x, y: this.y, w: this.w, h: this.h };
    this._boundsDirty = true;

    this.onUpdate = null;
    this.onRender = null;
    this.onCollision = null;
  }

  _getSpriteImage() {
    if (!this.spriteData) {
      this._spriteImg = null;
      this._spriteSrc = null;
      return null;
    }
    if (this._spriteSrc !== this.spriteData || !this._spriteImg) {
      const img = new Image();
      img.src = this.spriteData;
      this._spriteImg = img;
      this._spriteSrc = this.spriteData;
    }
    if (this._spriteImg.complete && this._spriteImg.naturalWidth > 0) {
      return this._spriteImg;
    }
    return null;
  }

  markBoundsDirty() {
    this._boundsDirty = true;
  }

  getCenter() {
    return {
      x: this.x + this.w / 2,
      y: this.y + this.h / 2
    };
  }

  getRotationRad() {
    return (this.rotation * Math.PI) / 180;
  }

  containsPoint(wx, wy) {
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const rad = -(this.rotation * Math.PI) / 180;
    const dx = wx - cx;
    const dy = wy - cy;
    const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
    const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
    return (
      localX >= -this.w / 2 &&
      localX <= this.w / 2 &&
      localY >= -this.h / 2 &&
      localY <= this.h / 2
    );
  }

  getWorldBounds() {
    if (!this._boundsDirty) {
      return this._boundsCache;
    }

    const b = this._boundsCache;
    if (!this.rotation || this.rotation % 360 === 0) {
      b.x = this.x;
      b.y = this.y;
      b.w = this.w;
      b.h = this.h;
    } else {
      const rad = (this.rotation * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const bw = this.w * cos + this.h * sin;
      const bh = this.w * sin + this.h * cos;
      const cx = this.x + this.w / 2;
      const cy = this.y + this.h / 2;
      b.x = cx - bw / 2;
      b.y = cy - bh / 2;
      b.w = bw;
      b.h = bh;
    }
    this._boundsDirty = false;
    return b;
  }

  clone() {
    return Entity.fromJSON(this.toJSON());
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      x: Math.round(this.x),
      y: Math.round(this.y),
      w: Math.round(this.w),
      h: Math.round(this.h),
      rotation: Math.round(this.rotation * 10) / 10,
      color: this.color,
      spriteData: this.spriteData || null,
      tag: this.tag,
      behavior: this.behavior,
      isStatic: this.isStatic,
      isTrigger: this.isTrigger,
      useGravity: this.useGravity,
      speed: this.speed,
      jumpForce: this.jumpForce
    };
  }

  static fromJSON(data) {
    return new Entity(data.name, data.x, data.y, data.w, data.h, data);
  }

  applyBuiltInBehavior(dt, input, engine) {
    const maxW = engine.worldWidth || engine.width;
    const maxH = engine.worldHeight || engine.height;
    const isTopDown = engine.viewMode === "top-down";

    if (this.behavior === "player") {
      const axis = input.getMoveAxis();

      if (isTopDown) {
        this.vx = axis.x * this.speed;
        this.vy = axis.y * this.speed;
      } else {
        this.vx = axis.x * this.speed;
        if (
          (input.isDown("Space") || input.isDown("ArrowUp") || input.isDown("KeyW") || input.touch.jump) &&
          this.grounded
        ) {
          this.vy = -this.jumpForce;
          this.grounded = false;
        }
      }

      if (!engine.infiniteWorld) {
        if (this.x < 0) {
          this.x = 0;
          this._boundsDirty = true;
        }
        if (this.x + this.w > maxW) {
          this.x = maxW - this.w;
          this._boundsDirty = true;
        }
        if (this.y < 0) {
          this.y = 0;
          this._boundsDirty = true;
        }
        if (this.y + this.h > maxH) {
          this.y = maxH - this.h;
          this._boundsDirty = true;
        }
      }
    } else if (this.behavior === "coin") {
      this._timer += dt * 4;
      this.y = this._startY + Math.sin(this._timer) * 6;
      this._boundsDirty = true;
    } else if (this.behavior === "patrol") {
      this.vx = (this.speed * 0.5) * this._dir;
      if (this.x > this._startX + 80) this._dir = -1;
      if (this.x < this._startX - 80) this._dir = 1;
    } else if (this.behavior === "obstacle") {
      this._timer += dt * 3;
      if (!this.isStatic && this.speed > 0) {
        this.vx = (this.speed * 0.4) * this._dir;
        if (this.x > this._startX + 60) this._dir = -1;
        if (this.x < this._startX - 60) this._dir = 1;
      }
    }
  }

  _drawBody(ctx, x, y, w, h, zoom = 1) {
    const spriteImg = this._getSpriteImage();
    if (spriteImg) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spriteImg, x, y, w, h);
      ctx.restore();
      return;
    }

    if (this.color) {
      ctx.fillStyle = this.color;
      ctx.fillRect(x, y, w, h);
    }

    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 1 / zoom;
    ctx.strokeRect(x, y, w, h);
  }

  render(ctx, debug = false, isSelected = false, zoom = 1) {
    const hasRotation = this.rotation && this.rotation % 360 !== 0;

    if (!hasRotation && !isSelected && !this.onRender) {
      this._drawBody(ctx, this.x, this.y, this.w, this.h, zoom);

      if (debug) {
        ctx.strokeStyle = this.isTrigger ? "#facc15" : "#22c55e";
        ctx.lineWidth = 1 / zoom;
        ctx.strokeRect(this.x, this.y, this.w, this.h);
      }
      return;
    }

    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const rad = (this.rotation * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    if (hasRotation) ctx.rotate(rad);

    if (this.onRender) {
      this.onRender(ctx);
    } else {
      this._drawBody(ctx, -this.w / 2, -this.h / 2, this.w, this.h, zoom);
    }

    if (debug) {
      ctx.strokeStyle = this.isTrigger ? "#facc15" : "#22c55e";
      ctx.lineWidth = 1 / zoom;
      ctx.strokeRect(-this.w / 2, -this.h / 2, this.w, this.h);
    }

    if (isSelected) {
      const invZ = 1 / zoom;
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 2 * invZ;
      ctx.strokeRect(-this.w / 2 - 2 * invZ, -this.h / 2 - 2 * invZ, this.w + 4 * invZ, this.h + 4 * invZ);

      const rSize = 10 * invZ;
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(this.w / 2 - rSize / 2, this.h / 2 - rSize / 2, rSize, rSize);

      const handleDist = 26 * invZ;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.5 * invZ;
      ctx.beginPath();
      ctx.moveTo(0, -this.h / 2);
      ctx.lineTo(0, -this.h / 2 - handleDist);
      ctx.stroke();

      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, -this.h / 2 - handleDist, 6 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#060911";
      ctx.lineWidth = 1.5 * invZ;
      ctx.stroke();
    }

    ctx.restore();
  }
}

class Scene {
  constructor(name = "MainScene") {
    this.name = name;
    this.entities = [];
    // Komponen UI kontrol ditempatkan secara manual oleh user (kosong secara default)
    // Item: { id, type: "btn-left"|"btn-right"|"btn-jump"|"joystick", x, y, size, label, targetPlayerId }
    this.uiControls = [];
    this.score = 0;
    this.onRenderUI = null;
  }

  add(...items) {
    for (const item of items) {
      this.entities.push(item);
    }
  }

  remove(entity) {
    this.entities = this.entities.filter((e) => e !== entity);
  }

  addUIControl(control) {
    const item = {
      id: control.id || "ui_" + Math.random().toString(36).slice(2, 8),
      type: control.type || "btn-left",
      x: Math.round(Number(control.x) || 40),
      y: Math.round(Number(control.y) || 340),
      size: Math.max(36, Math.round(Number(control.size) || (control.type === "joystick" ? 116 : 60))),
      label: control.label ?? (
        control.type === "btn-left" ? "◀" :
        control.type === "btn-right" ? "▶" :
        control.type === "btn-jump" ? "JUMP" : "JOYSTICK"
      ),
      targetPlayerId: control.targetPlayerId || ""
    };
    this.uiControls.push(item);
    return item;
  }

  removeUIControl(id) {
    this.uiControls = this.uiControls.filter((c) => c.id !== id);
  }

  toJSON() {
    return {
      name: this.name,
      entities: this.entities.map((e) => e.toJSON()),
      uiControls: this.uiControls.map((c) => ({ ...c }))
    };
  }

  static fromJSON(data) {
    const scene = new Scene(data.name || "MainScene");
    if (Array.isArray(data.entities)) {
      for (const entData of data.entities) {
        scene.add(Entity.fromJSON(entData));
      }
    }
    if (Array.isArray(data.uiControls)) {
      for (const uiData of data.uiControls) {
        scene.addUIControl(uiData);
      }
    }
    return scene;
  }

  update(dt, engine) {
    const list = this.entities;
    const len = list.length;
    let hasDestroyed = false;
    const isTopDown = engine.viewMode === "top-down";

    for (let i = 0; i < len; i++) {
      const e = list[i];
      if (!e.destroyed && e.isStatic && e._boundsDirty) {
        e.getWorldBounds();
      }
    }

    for (let i = 0; i < len; i++) {
      const ent = list[i];
      if (ent.destroyed) {
        hasDestroyed = true;
        continue;
      }

      ent.applyBuiltInBehavior(dt, engine.input, engine);
      if (ent.onUpdate) {
        ent.onUpdate(dt, engine.input, this);
      }

      if (!ent.isStatic) {
        if (!isTopDown && ent.useGravity) {
          ent.vy += engine.gravity * dt;
        }

        if (ent.vx !== 0) {
          ent.x += ent.vx * dt;
          ent._boundsDirty = true;
          this._resolveCollisions(ent, "x");
        }

        ent.grounded = false;
        if (ent.vy !== 0) {
          ent.y += ent.vy * dt;
          ent._boundsDirty = true;
          this._resolveCollisions(ent, "y");
        }
      }

      if (ent.destroyed) hasDestroyed = true;
    }

    if (hasDestroyed) {
      this.entities = list.filter((e) => !e.destroyed);
    }
  }

  _resolveCollisions(entity, axis) {
    const list = this.entities;
    const len = list.length;
    let bA = entity.getWorldBounds();

    for (let i = 0; i < len; i++) {
      const other = list[i];
      if (other === entity || other.destroyed) continue;

      const bB = other.getWorldBounds();

      if (
        bA.x < bB.x + bB.w &&
        bA.x + bA.w > bB.x &&
        bA.y < bB.y + bB.h &&
        bA.y + bA.h > bB.y
      ) {
        if (entity.behavior === "player" && other.behavior === "coin") {
          other.destroyed = true;
          this.score += 10;
        } else if (
          entity.behavior === "player" &&
          (other.tag === "hazard" || other.behavior === "obstacle")
        ) {
          entity.x = entity._startX;
          entity.y = entity._startY;
          entity.vx = 0;
          entity.vy = 0;
          entity._boundsDirty = true;
          bA = entity.getWorldBounds();
        }

        if (entity.onCollision) entity.onCollision(other);
        if (other.onCollision) other.onCollision(entity);

        if (entity.isTrigger || other.isTrigger) continue;

        const padX = (bA.w - entity.w) / 2;
        const padY = (bA.h - entity.h) / 2;

        if (axis === "x") {
          if (entity.vx > 0) entity.x = bB.x - bA.w + padX;
          else if (entity.vx < 0) entity.x = bB.x + bB.w + padX;
          entity.vx = 0;
          entity._boundsDirty = true;
          bA = entity.getWorldBounds();
        } else if (axis === "y") {
          if (entity.vy > 0) {
            entity.y = bB.y - bA.h + padY;
            entity.grounded = true;
          } else if (entity.vy < 0) {
            entity.y = bB.y + bB.h + padY;
          }
          entity.vy = 0;
          entity._boundsDirty = true;
          bA = entity.getWorldBounds();
        }
      }
    }
  }

  render(ctx, engine, selectedId = null) {
    const list = this.entities;
    const len = list.length;
    for (let i = 0; i < len; i++) {
      const ent = list[i];
      if (!ent.destroyed) {
        ent.render(ctx, engine.debug, ent.id === selectedId, engine.zoom);
      }
    }
  }

  static checkAABB(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }
}

class Light2DEngine {
  constructor(canvasId, config = {}) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) {
      throw new Error(`Canvas dengan id "${canvasId}" tidak ditemukan.`);
    }
    this.ctx = this.canvas.getContext("2d", { alpha: false });

    this.orientation = config.orientation || "landscape";
    this.viewMode = config.viewMode || "side-view"; // "side-view" | "top-down"
    this.worldWidth = config.worldWidth ?? (this.orientation === "portrait" ? 450 : 800);
    this.worldHeight = config.worldHeight ?? (this.orientation === "portrait" ? 800 : 450);
    this.fullscreen = config.fullscreen ?? true;

    this.gravity = config.gravity ?? 1100;
    this.bgColor = config.bgColor || "#0b1120";
    this.debug = config.debug ?? false;
    this.gridSize = config.gridSize ?? 20;
    this.showGrid = config.showGrid ?? true;

    this.input = new InputManager();
    this.currentScene = null;

    this.zoom = config.zoom ?? 1;
    this.minZoom = config.minZoom ?? 0.3;
    this.maxZoom = config.maxZoom ?? 3;
    this.panX = config.panX ?? 0;
    this.panY = config.panY ?? 0;

    this.mode = config.mode || "edit";
    this.cameraFollowPlayer = config.cameraFollowPlayer ?? true;
    this.infiniteWorld = config.infiniteWorld ?? false;
    this.matchParent = config.matchParent ?? false;
    this.selectedEntityId = null;
    this.selectedUIId = null;

    this.running = false;
    this.lastTime = 0;
    this.fps = 60;
    this._frameCount = 0;
    this._fpsTimer = 0;
    this._dpr = 1;
    this.onStatsUpdate = null;

    if (this.fullscreen) {
      this.resize(true);
      window.addEventListener("resize", () => this.resize(false));
    } else {
      this.width = this.canvas.width || this.worldWidth;
      this.height = this.canvas.height || this.worldHeight;
    }
  }

  setViewMode(mode) {
    this.viewMode = mode === "top-down" ? "top-down" : "side-view";
  }

  _syncWorldToParentSize() {
    const parentEl = this.canvas.parentElement;
    const rect = parentEl ? parentEl.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || window.innerWidth || 800));
    const h = Math.max(200, Math.round(rect.height || window.innerHeight || 450));
    this.worldWidth = w;
    this.worldHeight = h;
    this.orientation = h > w ? "portrait" : "landscape";
  }

  setMatchParent(enabled, recenter = true) {
    this.matchParent = !!enabled;
    if (this.matchParent) {
      this._syncWorldToParentSize();
      if (!this.fullscreen) {
        this.canvas.width = this.worldWidth;
        this.canvas.height = this.worldHeight;
        this.width = this.worldWidth;
        this.height = this.worldHeight;
      } else {
        this.resize(recenter);
      }
    } else {
      this.setOrientation(this.orientation, recenter);
    }
  }

  setOrientation(mode, recenter = true) {
    this.orientation = mode === "portrait" ? "portrait" : "landscape";
    if (this.matchParent) {
      this._syncWorldToParentSize();
    } else if (this.orientation === "portrait") {
      this.worldWidth = 450;
      this.worldHeight = 800;
    } else {
      this.worldWidth = 800;
      this.worldHeight = 450;
    }

    if (!this.fullscreen) {
      this.canvas.width = this.worldWidth;
      this.canvas.height = this.worldHeight;
      this.width = this.worldWidth;
      this.height = this.worldHeight;
    } else if (recenter) {
      this.resize(true);
    }
  }

  resize(centerCamera = false) {
    if (!this.fullscreen) return;
    const rect = this.canvas.getBoundingClientRect();
    this._dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));

    if (this.matchParent) {
      this.worldWidth = Math.max(200, this.width);
      this.worldHeight = Math.max(200, this.height);
      this.orientation = this.worldHeight > this.worldWidth ? "portrait" : "landscape";
    }

    this.canvas.width = Math.round(this.width * this._dpr);
    this.canvas.height = Math.round(this.height * this._dpr);
    this.ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);

    if (centerCamera) {
      if (this.matchParent) {
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
      } else {
        const fitScale = Math.min(
          (this.width - 32) / this.worldWidth,
          (this.height - 32) / this.worldHeight,
          1
        );
        this.zoom = Math.max(this.minZoom, fitScale);
        this.panX = (this.width - this.worldWidth * this.zoom) / 2;
        this.panY = (this.height - this.worldHeight * this.zoom) / 2;
      }
      if (this.onStatsUpdate) this.onStatsUpdate(this.fps, this.zoom);
    }
  }

  loadScene(scene) {
    this.currentScene = scene;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  stop() {
    this.running = false;
  }

  setZoom(nextZoom, pivotScreenX = null, pivotScreenY = null) {
    const clamped = Math.max(this.minZoom, Math.min(this.maxZoom, nextZoom));
    if (Math.abs(clamped - this.zoom) < 0.0001) return;

    const px = pivotScreenX ?? this.width / 2;
    const py = pivotScreenY ?? this.height / 2;

    const worldX = (px - this.panX) / this.zoom;
    const worldY = (py - this.panY) / this.zoom;

    this.zoom = clamped;
    this.panX = px - worldX * this.zoom;
    this.panY = py - worldY * this.zoom;

    if (this.onStatsUpdate) this.onStatsUpdate(this.fps, this.zoom);
  }

  panBy(dx, dy) {
    this.panX += dx;
    this.panY += dy;
  }

  resetView() {
    if (this.fullscreen) {
      this.resize(true);
    } else {
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      if (this.onStatsUpdate) this.onStatsUpdate(this.fps, this.zoom);
    }
  }

  _drawGrid() {
    if (!this.showGrid || this.mode !== "edit") return;
    const g = this.gridSize;
    const startX = Math.floor(-this.panX / this.zoom / g) * g - g;
    const endX = Math.ceil((this.width - this.panX) / this.zoom / g) * g + g;
    const startY = Math.floor(-this.panY / this.zoom / g) * g - g;
    const endY = Math.ceil((this.height - this.panY) / this.zoom / g) * g + g;

    this.ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    this.ctx.lineWidth = 1 / this.zoom;
    this.ctx.beginPath();
    for (let x = startX; x <= endX; x += g) {
      this.ctx.moveTo(x, startY);
      this.ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += g) {
      this.ctx.moveTo(startX, y);
      this.ctx.lineTo(endX, y);
    }
    this.ctx.stroke();

    this.ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    this.ctx.lineWidth = 1.5 / this.zoom;
    this.ctx.strokeRect(0, 0, this.worldWidth, this.worldHeight);
  }

  _loop(timestamp) {
    if (!this.running) return;

    const rawDt = (timestamp - this.lastTime) / 1000;
    const dt = Math.min(rawDt, 0.05);
    this.lastTime = timestamp;

    this._frameCount++;
    this._fpsTimer += rawDt;
    if (this._fpsTimer >= 0.5) {
      this.fps = Math.min(60, Math.round(this._frameCount / this._fpsTimer));
      this._frameCount = 0;
      this._fpsTimer = 0;
      if (this.onStatsUpdate) this.onStatsUpdate(this.fps, this.zoom);
    }

    if (this.currentScene && this.mode === "play") {
      this.currentScene.update(dt, this);
      if (this.cameraFollowPlayer !== false) {
        const player = this.currentScene.entities.find((e) => !e.destroyed && e.behavior === "player");
        if (player) {
          const pc = player.getCenter();
          const targetPanX = this.width * 0.5 - pc.x * this.zoom;
          const targetPanY = this.height * 0.5 - pc.y * this.zoom;
          const smooth = 1 - Math.exp(-8 * dt);
          this.panX += (targetPanX - this.panX) * smooth;
          this.panY += (targetPanY - this.panY) * smooth;
        }
      }
    }

    this.ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    this.ctx.fillStyle = this.bgColor;
    this.ctx.fillRect(0, 0, this.width, this.height);

    this.ctx.save();
    this.ctx.translate(this.panX, this.panY);
    this.ctx.scale(this.zoom, this.zoom);

    if (this.mode === "edit") {
      this._drawGrid();
    } else if (!this.infiniteWorld) {
      this.ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      this.ctx.lineWidth = 1 / this.zoom;
      this.ctx.strokeRect(0, 0, this.worldWidth, this.worldHeight);
    }

    if (this.currentScene) {
      this.currentScene.render(
        this.ctx,
        this,
        this.mode === "edit" ? this.selectedEntityId : null
      );
    }

    this.ctx.restore();

    if (this.currentScene && this.currentScene.onRenderUI) {
      this.currentScene.onRenderUI(this.ctx, this.currentScene);
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}
