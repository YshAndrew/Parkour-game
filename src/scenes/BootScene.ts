import Phaser from 'phaser';
import { preloadArt } from '../render/levelArt';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload() {
    preloadArt(this);
  }

  create() {
    this.cameras.main.setBackgroundColor('#14222c');
    this.scene.launch('game');
  }
}
