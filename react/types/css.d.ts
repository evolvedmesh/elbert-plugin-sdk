/** `import styles from './x.module.css'`: the class names, renamed to be unique to the file. */
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}

/** `import './app.css'`: bundled into `plugin.css`, which Elbert applies to the page's elements. */
declare module '*.css' {}
