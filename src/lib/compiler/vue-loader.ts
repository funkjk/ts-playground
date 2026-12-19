export interface CompiledSfcResult {
  code: string;
  css: string;
}

export async function compileVueSfc(source: string, filename: string): Promise<CompiledSfcResult> {
  const sfc = await import('@vue/compiler-sfc');
  const id = `v-${Math.abs(hashString(filename)).toString(36)}`;
  const { descriptor, errors } = sfc.parse(source, { filename });
  if (errors.length > 0) {
    throw new Error(`Vue SFC parse error in ${filename}: ${errors.map((e) => e.message).join('; ')}`);
  }

  let css = '';
  for (const style of descriptor.styles) {
    const styleResult = sfc.compileStyle({
      source: style.content,
      filename,
      id,
      scoped: style.scoped,
    });
    if (styleResult.errors.length > 0) {
      throw new Error(
        `Vue style error in ${filename}: ${styleResult.errors.map((e) => String(e)).join('; ')}`,
      );
    }
    css += `${styleResult.code}\n`;
  }

  const hasScoped = descriptor.styles.some((s) => s.scoped);
  let scriptCode = 'const _sfc_main = {};';

  if (descriptor.script || descriptor.scriptSetup) {
    const compiledScript = sfc.compileScript(descriptor, {
      id,
      inlineTemplate: true,
      templateOptions: {
        compilerOptions: {
          scopeId: hasScoped ? `data-v-${id}` : undefined,
        },
      },
    });
    scriptCode = compiledScript.content.replace(/export\s+default/, 'const _sfc_main =');
  } else if (descriptor.template) {
    const compiledTemplate = sfc.compileTemplate({
      source: descriptor.template.content,
      filename,
      id,
      scoped: hasScoped,
    });
    if (compiledTemplate.errors.length > 0) {
      throw new Error(
        `Vue template error in ${filename}: ${compiledTemplate.errors.map((e) => String(e)).join('; ')}`,
      );
    }
    scriptCode = `${compiledTemplate.code}\nconst _sfc_main = { render };`;
  }

  const scopeSuffix = hasScoped ? `\n_sfc_main.__scopeId = "data-v-${id}";` : '';
  return {
    code: `${scriptCode}${scopeSuffix}\nexport default _sfc_main;\n`,
    css,
  };
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return hash;
}
