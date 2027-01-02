import { lua, lauxlib, lualib, to_luastring, to_jsstring } from 'fengari';

export type LuaValue = number | string | boolean | null;
export type HostFn = (args: LuaValue[]) => LuaValue | LuaValue[] | undefined | void;

interface ScriptEnv {
  ref: number;
  loaded: Set<string>;
  self: string | null;
}

export class LuaVM {
  L: any;
  private globalsRef = 0;
  private envs = new Map<string, ScriptEnv>();
  private callStack: string[] = [];
  private hostFns = new Map<string, HostFn>();
  errors: string[] = [];

  constructor() {
    this.L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(this.L);
    lua.lua_pushglobaltable(this.L);
    this.globalsRef = lauxlib.luaL_ref(this.L, lua.LUA_REGISTRYINDEX);
    this.installCompat();
  }


  static preprocess(src: string): string {
    return src.replace(/\bfor\s+([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)?)\s+in\s+([A-Za-z_][A-Za-z0-9_]*)\s+do\b/g, (m, vars, expr) => {
      if (['ipairs', 'pairs', 'next', 'gmatch'].includes(expr)) return m;
      return `for ${vars} in ipairs(${expr}) do`;
    });
  }

  private installCompat() {
    const prelude = `
math.mod = math.mod or math.fmod
string.gfind = string.gfind or string.gmatch
table.getn = table.getn or function(t) return #t end
format = format or string.format
gsub = gsub or string.gsub
strfind = strfind or string.find
strlen = strlen or string.len
strsub = strsub or string.sub
getn = getn or function(t) return #t end
`;
    this.execGlobal(prelude, 'compat');
  }

  installHost(name: string, fn: HostFn) {
    this.hostFns.set(name.toLowerCase(), fn);
    const wrapped = (L: any) => {
      const args: LuaValue[] = [];
      const n = lua.lua_gettop(L);
      for (let i = 1; i <= n; i++) {
        const t = lua.lua_type(L, i);
        if (t === lua.LUA_TNUMBER) args.push(lua.lua_tonumber(L, i));
        else if (t === lua.LUA_TSTRING) args.push(lua.lua_tojsstring(L, i));
        else if (t === lua.LUA_TBOOLEAN) args.push(lua.lua_toboolean(L, i));
        else if (t === lua.LUA_TNIL || t === lua.LUA_TNONE) args.push(null);
        else if (t === lua.LUA_TTABLE) args.push('[table]');
        else args.push('[value]');
      }
      try {
        const res = fn(args);
        if (res === undefined || res === null) return 0;
        const arr = Array.isArray(res) ? res : [res];
        let pushed = 0;
        for (const v of arr) {
          if (v === null || v === undefined) { lua.lua_pushnil(L); pushed++; }
          else if (typeof v === 'number') {
            if (Number.isInteger(v)) lua.lua_pushinteger(L, v);
            else lua.lua_pushnumber(L, v);
            pushed++;
          } else if (typeof v === 'boolean') { lua.lua_pushboolean(L, v); pushed++; }
          else { lua.lua_pushstring(L, to_luastring(String(v))); pushed++; }
        }
        return pushed;
      } catch (e) {
        this.recordError(`${name}: ${(e as Error).message}`);
        return 0;
      }
    };
    lua.lua_pushcfunction(this.L, wrapped);
    lua.lua_setglobal(this.L, to_luastring(name));
  }

  recordError(msg: string) {
    if (this.errors.length < 200) this.errors.push(msg);
    console.warn('[lua]', msg);
  }

  private pushRegistryRef(ref: number) {
    lua.lua_rawgeti(this.L, lua.LUA_REGISTRYINDEX, ref);
  }

  private createEnv(): number {
    const L = this.L;
    lua.lua_newtable(L);
    lua.lua_newtable(L);
    this.pushRegistryRef(this.globalsRef);
    lua.lua_setfield(L, -2, to_luastring('__index'));
    lua.lua_setmetatable(L, -2);
    return lauxlib.luaL_ref(L, lua.LUA_REGISTRYINDEX);
  }

  private envFor(key: string): ScriptEnv {
    const k = key.toLowerCase();
    let env = this.envs.get(k);
    if (!env) {
      env = { ref: this.createEnv(), loaded: new Set(), self: null };
      this.envs.set(k, env);
    }
    return env;
  }

  hasEnv(key: string): boolean {
    return this.envs.has(key.toLowerCase());
  }

  currentEnv(): string {
    return this.callStack.length ? this.callStack[this.callStack.length - 1] : '';
  }

  setGlobal(name: string, value: LuaValue) {
    const base = lua.lua_gettop(this.L);
    this.pushRegistryRef(this.globalsRef);
    if (value === null || value === undefined) lua.lua_pushnil(this.L);
    else if (typeof value === 'number') lua.lua_pushnumber(this.L, value);
    else if (typeof value === 'boolean') lua.lua_pushboolean(this.L, value);
    else lua.lua_pushstring(this.L, to_luastring(value));
    lua.lua_setfield(this.L, -2, to_luastring(name));
    lua.lua_settop(this.L, base);
  }

  execGlobal(code: string, chunkName = 'chunk'): boolean {
    const L = this.L;
    const base = lua.lua_gettop(L);
    let st = lauxlib.luaL_loadbuffer(L, to_luastring(code), null, to_luastring(chunkName));
    if (st !== lua.LUA_OK) {
      this.recordError(`load ${chunkName}: ${lua.lua_tojsstring(L, -1)}`);
      lua.lua_settop(L, base);
      return false;
    }
    st = lua.lua_pcall(L, 0, 0, 0);
    if (st !== lua.LUA_OK) {
      this.recordError(`run ${chunkName}: ${lua.lua_tojsstring(L, -1)}`);
      lua.lua_settop(L, base);
      return false;
    }
    lua.lua_settop(L, base);
    return true;
  }

  loadIntoEnv(ownerKey: string, modKey: string, src: string): boolean {
    const env = this.envFor(ownerKey);
    if (env.loaded.has(modKey)) return true;
    env.loaded.add(modKey);
    src = LuaVM.preprocess(src);
    const L = this.L;
    const base = lua.lua_gettop(L);
    let st = lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring(modKey));
    if (st !== lua.LUA_OK) {
      const msg = lua.lua_tojsstring(L, -1);
      this.recordError(`load ${modKey}: ${msg}`);
      lua.lua_settop(L, base);
      env.loaded.delete(modKey);
      return false;
    }
    this.pushRegistryRef(env.ref);
    lua.lua_setupvalue(L, -2, 1);
    this.callStack.push(ownerKey.toLowerCase());
    st = lua.lua_pcall(L, 0, 0, 0);
    this.callStack.pop();
    if (st !== lua.LUA_OK) {
      const msg = lua.lua_tojsstring(L, -1);
      this.recordError(`run ${modKey}: ${msg}`);
      lua.lua_settop(L, base);
      return false;
    }
    lua.lua_settop(L, base);
    return true;
  }

  private clampStack() {
    try {
      const top = lua.lua_gettop(this.L);
      if (top > 40) lua.lua_settop(this.L, 0);
    } catch {
      try { lua.lua_settop(this.L, 0); } catch { /* ignore */ }
    }
  }

  hasFunction(envKey: string, fn: string): boolean {
    const env = this.envs.get(envKey.toLowerCase());
    if (!env) return false;
    const L = this.L;
    const base = lua.lua_gettop(L);
    this.pushRegistryRef(env.ref);
    lua.lua_getfield(L, -1, to_luastring(fn));
    const ok = lua.lua_type(L, -1) === lua.LUA_TFUNCTION;
    lua.lua_settop(L, base);
    return ok;
  }

  private setSelf(env: ScriptEnv, self: string | null) {
    const L = this.L;
    const base = lua.lua_gettop(L);
    this.pushRegistryRef(env.ref);
    if (self === null) lua.lua_pushnil(L);
    else lua.lua_pushstring(L, to_luastring(self));
    lua.lua_setfield(L, -2, to_luastring('self'));
    lua.lua_settop(L, base);
  }

  call(envKey: string, fn: string, args: LuaValue[] = [], self: string | null = null): { ok: boolean; results: LuaValue[] } {
    const key = envKey.toLowerCase();
    const env = this.envs.get(key);
    if (!env) return { ok: false, results: [] };
    const L = this.L;
    const base = lua.lua_gettop(L);
    const prevSelf = env.self;
    env.self = self;
    this.setSelf(env, self);
    this.pushRegistryRef(env.ref);
    lua.lua_getfield(L, -1, to_luastring(fn));
    if (lua.lua_type(L, -1) !== lua.LUA_TFUNCTION) {
      lua.lua_settop(L, base);
      env.self = prevSelf;
      this.setSelf(env, prevSelf);
      return { ok: false, results: [] };
    }
    lua.lua_remove(L, -2);
    for (const a of args) {
      if (a === null || a === undefined) lua.lua_pushnil(L);
      else if (typeof a === 'number') lua.lua_pushnumber(L, a);
      else if (typeof a === 'boolean') lua.lua_pushboolean(L, a);
      else lua.lua_pushstring(L, to_luastring(String(a)));
    }
    this.callStack.push(key);
    const st = lua.lua_pcall(L, args.length, lua.LUA_MULTRET, 0);
    this.callStack.pop();
    if (st !== lua.LUA_OK) {
      const msg = lua.lua_tojsstring(L, -1);
      this.recordError(`${key}:${fn}: ${msg}`);
      lua.lua_settop(L, base);
      env.self = prevSelf;
      this.setSelf(env, prevSelf);
      return { ok: false, results: [] };
    }
    const top = lua.lua_gettop(L);
    const count = top - base;
    const results: LuaValue[] = [];
    for (let i = 0; i < count; i++) {
      const idx = base + 1 + i;
      const t = lua.lua_type(L, idx);
      if (t === lua.LUA_TNUMBER) results.push(lua.lua_tonumber(L, idx));
      else if (t === lua.LUA_TSTRING) results.push(lua.lua_tojsstring(L, idx));
      else if (t === lua.LUA_TBOOLEAN) results.push(lua.lua_toboolean(L, idx));
      else results.push(null);
    }
    lua.lua_settop(L, base);
    env.self = prevSelf;
    this.setSelf(env, prevSelf);
    return { ok: true, results };
  }

  setEnvVar(envKey: string, name: string, value: LuaValue) {
    const env = this.envs.get(envKey.toLowerCase());
    if (!env) return;
    const L = this.L;
    const base = lua.lua_gettop(L);
    this.pushRegistryRef(env.ref);
    if (value === null || value === undefined) lua.lua_pushnil(L);
    else if (typeof value === 'number') lua.lua_pushnumber(L, value);
    else lua.lua_pushstring(L, to_luastring(String(value)));
    lua.lua_setfield(L, -2, to_luastring(name));
    lua.lua_settop(L, base);
  }

  getEnvVar(envKey: string, name: string): LuaValue {
    const env = this.envs.get(envKey.toLowerCase());
    if (!env) return null;
    const L = this.L;
    const base = lua.lua_gettop(L);
    this.pushRegistryRef(env.ref);
    lua.lua_getfield(L, -1, to_luastring(name));
    let v: LuaValue = null;
    const t = lua.lua_type(L, -1);
    if (t === lua.LUA_TNUMBER) v = lua.lua_tonumber(L, -1);
    else if (t === lua.LUA_TSTRING) v = lua.lua_tojsstring(L, -1);
    else if (t === lua.LUA_TBOOLEAN) v = lua.lua_toboolean(L, -1);
    lua.lua_settop(L, base);
    return v;
  }

  envKeys(): string[] {
    return [...this.envs.keys()];
  }
}
