/**
 * 剧情战役数据（由 art_src/story/story-content.cjs + art_src/story/build_story_data.cjs 生成，请勿手改副本）
 * 按 meta.id 关联内置关卡；程序图与编辑器图不挂剧情字幕。
 */

import type { StarCriteria } from './p2-contracts.ts';

export interface StoryEcho {
  text: string;
  textEn: string;
}

export interface RelicTriggerBand {
  kind: 'chisel' | 'locker' | 'valve-map';
  /** 触发带覆盖的格子 x 区间 [x0, x1)，位于封闭走廊内（岩顶封到第 0 行），不可绕行 */
  x0: number;
  x1: number;
  floorY: number;
}

export interface FurnaceTriggerBand {
  index: number;
  x0: number;
  x1: number;
  floorY: number;
}

export interface StoryPropPlacement {
  /** story-props.png 32×32 精灵帧下标 */
  frame: number;
  /** 摆件站立的瓦片格 x（底边贴 (ty+1)*16） */
  tx: number;
  ty: number;
}

export interface HuskDecorPlacement {
  tx: number;
  ty: number;
}

export interface StoryLevelData {
  id: string;
  story: string;
  storyEn: string;
  winStory: string;
  winStoryEn: string;
  echoes: [StoryEcho, StoryEcho];
  relicTriggers: RelicTriggerBand[];
  furnaceTriggers: FurnaceTriggerBand[];
  props: StoryPropPlacement[];
  huskDecor: HuskDecorPlacement[];
  stars: StarCriteria;
}

export const STORY_CAMPAIGN_TAG = 'dusk-moss-story';

export const STORY_LEVELS: StoryLevelData[] = [
  {
    "id": "moss-outpost",
    "story": "油只够七夜。燧出发去找锁死黄昏的师父。",
    "storyEn": "Oil for seven nights. Sui seeks the master who locked dusk.",
    "winStory": "一起长大的守火人藜送燧出门，把老灯匠柏叔的封蜡信塞进他包里。燧从围巾尾结封着的母火火种引火星，点着了第一盏灯柱。推开金拱，门基亮起暖光，铜管里长庚三年来第一次回他的话：『别往前走。』",
    "winStoryEn": "Li, the hearth-keeper who grew up with Sui, slips a letter from old lamplighter Bo into his pack. Sui lights his first lantern post with the tinder sealed in his scarf knot. Pushing open the golden gate, he sees its base glow warm, and Changgeng speaks through the pipe—his first reply in three years: 'Don't go on.'",
    "echoes": [
      {
        "text": "铜芯旧录音：母亲哼的半首摇篮调。",
        "textEn": "An old recording in the core: half of his mother's lullaby."
      },
      {
        "text": "铜芯旧录音里师父叮嘱：『风大抓稳围巾。』",
        "textEn": "Changgeng's old recording: 'Hold your scarf tight in high wind.'"
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 0,
        "tx": 82,
        "ty": 13
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 48400,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "broken-arches",
    "story": "断桥青石上，刻着父母当年的名字。",
    "storyEn": "Two names are carved into the old bridge stone.",
    "winStory": "青石上刻着岑远与苏蘅——燧的父亲与母亲，旁边画着母亲惯画的双圈。三年前就在这座桥头，师父把十四岁的燧拽回来逼他独自走，当晚两人再没回来。石缝刻字：『西三灯差一管，接上回家。』燧这才读懂，他们离回家只差一根管。",
    "winStoryEn": "Cen Yuan and Su Heng—Sui's father and mother—carved beside her twin circles. At this bridgehead three years ago Changgeng pulled fourteen-year-old Sui off the line and sent him home alone; they never came back. In a crack of stone: 'One pipe short. Hook it in and we go home.' Sui finally sees how close they came.",
    "echoes": [
      {
        "text": "铜芯旧录音里父亲说：『阿燧，跑慢点，路长。』",
        "textEn": "His father's old recording: 'Slow down, Sui—the road is long.'"
      },
      {
        "text": "铜芯旧录音：母亲哼歌，针脚跟着打拍。",
        "textEn": "An old recording in the core: his mother humming over knitting needles."
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 8,
        "tx": 19,
        "ty": 13
      },
      {
        "frame": 0,
        "tx": 89,
        "ty": 13
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 52800,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "cold-moss-vein",
    "story": "热气顺着铜管往地底走，那个声音也越来越近。",
    "storyEn": "Heat hums down the pipes. The voice grows nearer.",
    "winStory": "油尺只剩五夜。管槽石龛里燧找到父亲的刻刀和一张双管草图：『主管堵了，辅路也能走热。』他把刻刀收进怀里，在终点常亮门灯旁冲铜管喊：『你活着！凭什么锁太阳？』长庚低声答：『叫藜省着油……回来吧。』",
    "winStoryEn": "Five nights of oil left. In a pipe-side niche Sui finds his father's engraving knife and a sketch of paired pipes: 'Block the main, and heat still runs the side way.' He tucks the knife away. At the lit gate lamp he shouts: 'You're alive! Why lock the sun?' Changgeng answers, hoarse: 'Tell Li to save oil... come home.'",
    "echoes": [
      {
        "text": "铜芯旧录音里师父教他：『看准了再跳。』",
        "textEn": "An early recording of his master: 'See the landing first, then jump.'"
      },
      {
        "text": "铜芯里父亲的口头禅录音：『管子顺，心也顺。』",
        "textEn": "His father's old saying on record: 'Pipes clear, heart light.'"
      }
    ],
    "relicTriggers": [
      {
        "kind": "chisel",
        "x0": 54,
        "x1": 58,
        "floorY": 13
      }
    ],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 1,
        "tx": 56,
        "ty": 12
      },
      {
        "frame": 6,
        "tx": 61,
        "ty": 12
      },
      {
        "frame": 0,
        "tx": 91,
        "ty": 12
      }
    ],
    "huskDecor": [
      {
        "tx": 66,
        "ty": 12
      }
    ],
    "stars": {
      "targetMs": 52800,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "sky-spire-gate",
    "story": "登上云海断塔，去敲日晷环锁死的门。",
    "storyEn": "Climb the cloud spire to the ring's locked gate.",
    "winStory": "断塔铁闸上的铜链是从核心拉紧的。长庚在铜管里说：『铜楔卡住齿轮，才没让高热烧山；主杆像弹簧手刹，得有人压着，我三年没离座。热聚山顶，山下管冷透；外管锈死，硬开照样烧山。』每推开一座金拱就接回一段主管。燧道：『那就修管。』",
    "winStoryEn": "Changgeng pulls the chain tight from the core. Over the pipe he says: 'A copper wedge holds the gears and kept heat from burning the mountain. The main lever springs back unless pressed—three years I've stayed. Heat pools at the peak, lower pipes froze. Force rusted pipes and we burn.' Each gate opened joins a pipe back. Sui: 'Then we mend them.'",
    "echoes": [
      {
        "text": "铜芯里师父的旧录音：『再压一格就稳了……』",
        "textEn": "Changgeng's old recording: 'One more notch and it'll hold...'"
      },
      {
        "text": "铜芯录着一段走调山曲，哼到一半停了。",
        "textEn": "An old recording of a tuneless mountain hum, stopping halfway."
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 9,
        "tx": 11,
        "ty": 24
      },
      {
        "frame": 0,
        "tx": 80,
        "ty": 8
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 48400,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "ore-drift-isles",
    "story": "主旋梯被封，去矿场待命棚绕远路。",
    "storyEn": "Main stairs barred. Take the ore tracks past the depot.",
    "winStory": "待命棚铁柜里，铜哨裹着包哨纸：『哨子吹得响，脚下要稳，别学你爹娘往险处跑。』燧揉皱又展平。石坎来话要母灯封底油救外荒孩子——可那点底油烧不热一村，舀走反而让母火立熄。藜拒绝借油，许诺修管送热。石坎撂话：最后一夜还不见热气，他自己拿。",
    "winStoryEn": "In the depot locker the whistle sits in its old wrapping: 'Loud whistle, steady feet. Don't chase danger like your parents.' Sui crumples it, then smooths it. Shikan wants the mother-lamp's base oil—too little for a village, yet draining it snuffs our flame. Li refuses and promises pipe heat. Shikan swears to take it on the last night.",
    "echoes": [
      {
        "text": "铜芯里师父旧录音笑骂：『毛手毛脚，像你爹。』",
        "textEn": "An old recording of his master laughing: 'Clumsy, just like your dad.'"
      },
      {
        "text": "铜芯存着矿队旧点名录音，末尾一声『到』。",
        "textEn": "An old mine roll-call recording in the core, ending in a warm 'here'."
      }
    ],
    "relicTriggers": [
      {
        "kind": "locker",
        "x0": 44,
        "x1": 48,
        "floorY": 14
      }
    ],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 2,
        "tx": 46,
        "ty": 13
      },
      {
        "frame": 0,
        "tx": 93,
        "ty": 13
      }
    ],
    "huskDecor": [
      {
        "tx": 27,
        "ty": 13
      },
      {
        "tx": 80,
        "ty": 13
      }
    ],
    "stars": {
      "targetMs": 55000,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "gale-canyon",
    "story": "绕了两天远路，包里那封信该拆了。",
    "storyEn": "Two days of detours. Bo's letter is ready to be opened.",
    "winStory": "主旋梯不锁本可当夜直达，绕矿轨折返却在野外多烧两夜油，油尺从五夜跌到三夜。拆开的信写于封环夜前夜：长庚提议派岑远、苏蘅去最险西线，柏叔补记两人未归。燧问：『凭什么派我爹娘、撵我回去？』长庚哑声道：『西线是我提的……命债我认。』燧顶回：『所以你就替所有人锁了日子？』",
    "winStoryEn": "Open main stairs would have reached it that night; detours cost two extra nights of oil, five down to three. Written the night before, the letter has Changgeng proposing Cen Yuan and Su Heng for the west line. Bo's note: they died. 'Why my parents? Why send me back?'—'I named the west line. That debt is mine.'—'So you locked everyone's days?'",
    "echoes": [
      {
        "text": "铜芯里柏叔生前的录音：『腊月的管子最易炸。』",
        "textEn": "Bo's old recording in the core: 'Pipes burst easiest in deep frost.'"
      },
      {
        "text": "铜芯录着风大时驿站门环的碰撞声。",
        "textEn": "A recording in the core: station door-rings knocking in strong wind."
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 0,
        "tx": 98,
        "ty": 13
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 57200,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "rusted-quench-works",
    "story": "铁齿逼他小步跳。铜管那头，藜的声音很急。",
    "storyEn": "Spikes slow his steps. Li's voice on the pipe is urgent.",
    "winStory": "双管草图对上了改造档案：旁管是后人加装的，原厂图没画，长庚又半闭铜管阀三年不听核对。档案写明：锁死黄昏苔脉冬天也枯根，须切回潮律（让昼夜重新转起来）。藜试开母灯阀想化表层霜，水锤却把表顶进红区，她猛关阀：『慢火才行……我手还在抖。去门闩堡找阀位母图！』",
    "winStoryEn": "The sketch matches a retrofit archive of bypass pipes added later, missing from Changgeng's factory map. Locked dusk starves moss-veins by winter: only the Tide-Turn (turning day and night again) saves them. Li cracks a valve and water-hammer slams the gauge red. She shuts it: 'Slow heat... My hands shake. Bolted Citadel—get its valve map!'",
    "echoes": [
      {
        "text": "铜芯里旧口诀录音：『慢火烘管，急火伤铜。』",
        "textEn": "An old rule in the core: 'Warm pipes slow; haste cracks brass.'"
      },
      {
        "text": "铜芯里母亲的话录音：『别怕慢，怕乱。』",
        "textEn": "His mother's words on an old recording: 'Fear haste, not slow going.'"
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 6,
        "tx": 33,
        "ty": 12
      },
      {
        "frame": 5,
        "tx": 71,
        "ty": 12
      },
      {
        "frame": 0,
        "tx": 90,
        "ty": 12
      }
    ],
    "huskDecor": [
      {
        "tx": 84,
        "ty": 12
      }
    ],
    "stars": {
      "targetMs": 52800,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "bolt-citadel",
    "story": "下井进图柜廊，把阀位母图交给藜。",
    "storyEn": "Into the map vault—get the valve chart to Li.",
    "winStory": "穿过图柜廊时，风动铜管自动把母图送到灯集，藜核完次序回了话。推开金拱，门轴拉开泄压阀、放下撑爪托住主杆，长庚三年第一次松手（铜楔仍在）。铭牌：『换档泄热无旁路则伤人；推到潮律，自锁落扣。』长庚道：『我推杆，你去找藜。』燧答：『我去通旁管。别一个人扛，等我回来。』",
    "winStoryEn": "In the map vault a pneumatic tube sends the valve map to Li; she confirms the sequence. The gate opens the relief valve and drops a brace under the main lever—Changgeng lets go after three years (wedge in). Plate: 'Heat unvented breaks pipes; at the Tide-Turn it self-locks.' 'I'll push,' he says. Sui: 'I'll clear the pipes. Don't go alone.'",
    "echoes": [
      {
        "text": "铜芯里长庚旧录音：『这机关倔，得哄着来。』",
        "textEn": "Changgeng's old recording: 'Stubborn machinery—coax it gently.'"
      },
      {
        "text": "铜芯老检修工录音：『托杆落座，才敢喘气。』",
        "textEn": "An old fitter's recording: 'Once the brace holds, a man may breathe.'"
      }
    ],
    "relicTriggers": [
      {
        "kind": "valve-map",
        "x0": 15,
        "x1": 21,
        "floorY": 18
      }
    ],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 3,
        "tx": 19,
        "ty": 17
      },
      {
        "frame": 6,
        "tx": 26,
        "ty": 17
      },
      {
        "frame": 9,
        "tx": 31,
        "ty": 18
      },
      {
        "frame": 9,
        "tx": 52,
        "ty": 11
      },
      {
        "frame": 11,
        "tx": 83,
        "ty": 7
      },
      {
        "frame": 5,
        "tx": 87,
        "ty": 7
      },
      {
        "frame": 0,
        "tx": 89,
        "ty": 7
      }
    ],
    "huskDecor": [
      {
        "tx": 23,
        "ty": 17
      }
    ],
    "stars": {
      "targetMs": 51700,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "three-furnace-foundry",
    "story": "油尺只剩最后一夜。踩铜盘叫醒三座冷炉。",
    "storyEn": "One night left on the gauge. Wake the three cold furnaces.",
    "winStory": "排压铜盘被踩亮，余热顺着旁管化了霜。藜用铁千斤顶压住过载闸，母灯罩裂细纹仍稳。铁斗撞裂横档后被取暖的人拽住。藜隔窗喊：『修好旁管就点外驿公灯，出人一起修管！』人群退开三步却不走。石坎抱臂站在雪里：『天亮前我们在这儿看着。』长庚低声道：『原来伸手的不止我一个。』",
    "winStoryEn": "Steam vents; heat thaws the bypass pipes. Li's jack holds the hearth valve—glass cracks a line, yet holds. The cart cracks a rail; those who came for warmth hold it back. Li calls: 'Mend the bypass pipes, light outer lamps—help!' They step three paces off, yet stay. Shikan folds his arms: 'Till dawn, we watch.' Changgeng: 'Other hands reach too.'",
    "echoes": [
      {
        "text": "铜芯老铸师录音：『一炉开，别家炉也跟着喘。』",
        "textEn": "An old founder's recording: 'Warm one furnace and the rest breathe too.'"
      },
      {
        "text": "铜芯老铸工踩盘时的录音：『通了！』",
        "textEn": "An old caster's recording as a plate went down: 'It's through!'"
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [
      {
        "index": 0,
        "x0": 24,
        "x1": 30,
        "floorY": 15
      },
      {
        "index": 1,
        "x0": 58,
        "x1": 64,
        "floorY": 15
      },
      {
        "index": 2,
        "x0": 92,
        "x1": 98,
        "floorY": 15
      }
    ],
    "props": [
      {
        "frame": 4,
        "tx": 27,
        "ty": 14
      },
      {
        "frame": 4,
        "tx": 61,
        "ty": 14
      },
      {
        "frame": 4,
        "tx": 95,
        "ty": 14
      },
      {
        "frame": 5,
        "tx": 32,
        "ty": 14
      },
      {
        "frame": 5,
        "tx": 66,
        "ty": 14
      },
      {
        "frame": 5,
        "tx": 100,
        "ty": 14
      },
      {
        "frame": 0,
        "tx": 117,
        "ty": 14
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 68200,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "frostwind-viaduct",
    "story": "后半夜了。乘热风井升上高台。",
    "storyEn": "Past midnight. Ride the hot air shaft to the terrace.",
    "winStory": "后半夜，离天亮不远，栅外火把还亮着。燧第一次对铜管说软话：『当年跑回灯集，我最怕铜管再也不响。』三人约定：闸楼信号铃连响三声就动手——长庚在内闸挑铜楔推主杆，燧在闸楼压外环传动杆，藜在灯集稳母灯阀。长庚道：『你管你那头，我管我这头。』",
    "winStoryEn": "Past midnight; torches burn beyond the fence. Sui speaks softly into the pipe at last: 'Running home back then, I feared the pipe going quiet forever.' Signal: three bell-strokes on the shared line—Changgeng hooks out the wedge and pushes, Sui takes the outer lever, Li the hearth valve. 'You take your end,' he says, 'I'll take mine.'",
    "echoes": [
      {
        "text": "铜芯里长庚早年录音：『风廊风硬，别怕它。』",
        "textEn": "Changgeng's old voice in the core: 'The viaduct wind bites hard—don't fear it.'"
      },
      {
        "text": "铜芯里早年守夜人换班的低语录音。",
        "textEn": "An old recording in the core: night watchers murmuring at shift change."
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 5,
        "tx": 6,
        "ty": 13
      },
      {
        "frame": 6,
        "tx": 10,
        "ty": 13
      },
      {
        "frame": 0,
        "tx": 103,
        "ty": 13
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 60500,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "sunward-ascent",
    "story": "最后一段长阶通往外环露台。",
    "storyEn": "One last stairway to the outer terrace.",
    "winStory": "燧爬上露台最后一级宽台，腿抖着扶住栏杆，把旧铜哨凑近门旁常亮灯的铜管口吹了一长声。铜管里长庚立刻用扳手敲回清脆的两声：『不急。灯亮着，就不算输。』顿了顿，他又说：『按你的步子来——闸楼就在前面，我在那头等你。』",
    "winStoryEn": "Sui climbs the terrace's last wide step, legs shaking on the rail, and blows one long note on his old whistle into the pipe-mouth by the gate lamp. Changgeng answers at once with two wrench-taps: 'No hurry. As long as the lamp burns, you haven't lost.' Then, after a pause: 'At your own pace—the gatehouse is just ahead, and I'll be waiting.'",
    "echoes": [
      {
        "text": "铜芯早年录音里，师父的哨声在打拍。",
        "textEn": "An old recording: his master's whistle keeping time for young Sui."
      },
      {
        "text": "长庚旧录音里一声低笑：『跑得动就好。』",
        "textEn": "In an old recording Changgeng laughs softly: 'As long as you can run.'"
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 0,
        "tx": 81,
        "ty": 9
      },
      {
        "frame": 7,
        "tx": 77,
        "ty": 9
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 48400,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  },
  {
    "id": "tide-of-dawn-gate",
    "story": "闸楼里有外环传动杆。去推门。",
    "storyEn": "The outer lever waits inside the gatehouse.",
    "winStory": "三声铃落，燧压下外环传动杆，长庚挑铜楔推主杆；手一软滑回一颗棘齿便被棘爪咬住。燧帮他压稳杆，把师父的话还回去：『不急。灯亮着，就不算输。』长庚自己敲管两下：『再来一次，听你的拍子。』三人随哨拍推到底，锁扣『咔』地扣上。晨光里长庚摘下裂纹旧面具挂上灯柱：『回家。』",
    "winStoryEn": "Three bells: Sui leans on the outer lever as Changgeng hooks out the wedge and pushes—his arm slips, caught by the pawl one tooth back. Sui braces it: 'No hurry. As long as the lamp burns, you haven't lost.' His own taps: 'Once more, on your beat.' They push home on the whistle; the catch clicks. At dawn his cracked mask goes on a post. 'Home.'",
    "echoes": [
      {
        "text": "铜芯早年录音：『天亮前，铜管最暖。』",
        "textEn": "An old recording in the core: 'Before dawn, the pipes run warmest.'"
      },
      {
        "text": "铜芯录着多年前师徒一前一后的起跑哨。",
        "textEn": "An old recording: two starting whistles, a beat apart."
      }
    ],
    "relicTriggers": [],
    "furnaceTriggers": [],
    "props": [
      {
        "frame": 7,
        "tx": 96,
        "ty": 13
      },
      {
        "frame": 10,
        "tx": 100,
        "ty": 13
      },
      {
        "frame": 0,
        "tx": 103,
        "ty": 13
      }
    ],
    "huskDecor": [],
    "stars": {
      "targetMs": 59400,
      "requiredCoins": 6,
      "requireNoDeath": true
    }
  }
];

export const STORY_LEVEL_IDS: string[] = STORY_LEVELS.map((l) => l.id);

const storyById = new Map<string, StoryLevelData>(STORY_LEVELS.map((l) => [l.id, l]));

export function getStoryById(id: string): StoryLevelData | undefined {
  return storyById.get(id);
}

export interface EpilogueEntry {
  title: string;
  titleEn: string;
  text: string;
  textEn: string;
}

export const EPILOGUE: EpilogueEntry[] = [
  {
    "title": "潮起",
    "titleEn": "The Turning Tide",
    "text": "破晓后第三天，潮律终于走稳，太阳在傍晚重新落山。地管余热顺着修好的旁管暖进每一户，母灯改用地热与苔油混燃，新一批灯芯苔刚抽芽。父亲的刻刀放进万灯壁前的小木龛，那封信、包哨纸与日志抄件都收在灯志里。长庚在铺子里修灯柱，手背旧疤不再遮掩。燧洗净围巾晾在窗前——尾结里封了四年的母火火种，还是温温地红着。小孩问长庚当年为什么锁太阳，他停下手里的铜螺丝说：『那时候怕把你们都弄丢了。』",
    "textEn": "On the third evening after the dawn, the cycle finally settles and the sun sets on time. Heat from the mended bypass pipes warms house after house, and the mother-lamp runs on geothermal heat mixed with moss oil until the new moss-caps seed. Sui sets his father's engraving knife in the niche before the Wall of Lamps and files the letter and wrapping note as copies in the Chronicle. Changgeng mends lantern posts in the shop, his scarred hands uncovered. Washing his scarf, Sui finds the tinder sealed in its knot four years ago still glowing faintly red. A child asks why he locked the sun. Pausing over a brass screw, Changgeng says: 'Back then I was afraid of losing all of you.'"
  },
  {
    "title": "灯路未尽",
    "titleEn": "The Road of Lamps Goes On",
    "text": "外驿的公灯亮起来了。石坎的人住在旧驿站里修管，来烤火的人往炉膛里添柴——最后那夜在栅外举着的火把，如今插在雪地里给修路人照路。灯会散场那晚，铜管里传来几声新铃：更远的雾里还有没点灯的驿路。燧戴着他的浅色面具，推门走进了雾里。",
    "textEn": "The outer public lamps are lit now. Shikan's people stay in the old stations mending pipes, and travelers stopping for warmth toss wood into their stoves—the torches raised beyond our fence on that last night now stand in the snow to light workers' hands. On the night the lantern fair ends, new bells sound down the pipes: unlit roads still wait in the fog beyond. Wearing his pale mask, Sui opens the door and walks into the mist."
  }
];

export interface CodexEntry {
  id: string;
  cat: 'letter' | 'relic' | 'lore' | 'bestiary';
  iconSet: 'icons' | 'frost';
  icon: number;
  unlockIndex: number;
  title: string;
  titleEn: string;
  body: string;
  bodyEn: string;
}

export const CODEX_ENTRIES: CodexEntry[] = [
  {
    "id": "tinder-knot",
    "cat": "lore",
    "iconSet": "icons",
    "icon": 4,
    "unlockIndex": 0,
    "title": "围巾尾结与母火火种",
    "titleEn": "Scarf Knot and Mother-Fire Tinder",
    "body": "母亲苏蘅在封环夜当天清晨把一小粒母火火种封进燧围巾尾结的火绒里。火种长燃不灭，是燧一路点亮熄灭灯柱的引火物。母灯底座的红线以下封底油是母火根油，舀走它母火当场熄灭；母灯亮着，灯集才撑得住永暮的寒。",
    "bodyEn": "On the morning the Day-Dial was locked, Su Heng sealed a grain of mother-fire tinder inside the knot of Sui's scarf. It burns on and lights every cold lantern post he touches. Below the oil gauge's red line lies the mother-lamp's base oil: take it and the flame dies at once. As long as the lamp burns, the village endures locked dusk."
  },
  {
    "id": "lamplighter-bo",
    "cat": "letter",
    "iconSet": "icons",
    "icon": 7,
    "unlockIndex": 5,
    "title": "柏叔的封蜡信（抄件）",
    "titleEn": "Bo’s Wax-Sealed Letter (Copy)",
    "body": "正面是长庚写于封环夜前夜的预案：他预感内闸压力会顶破支管，打算派最老练的岑远、苏蘅夫妇带两名学徒去最锈最险的西外环开分流阀，信里写「一半信他们，一半是我怕守不住内闸」，并托师兄柏叔「要是我回不来，把这封信交给燧」。背面是柏叔后来补记的一行字：「霜月十九夜按此派单，岑远、苏蘅护学徒未归。」柏叔那年腊月病故前把蜡封信交给灯集后辈藜，信封外写「等燧肯问那年的事了，再给他拆」。",
    "bodyEn": "Front side—Changgeng's unsent plan written the night before the sealing: fearing the inner station's pressure would burst the branch pipes, he planned to send his most seasoned pipe-runners Cen Yuan and Su Heng with two apprentices to open the relief valves on the rusted west ring. He asked his fellow lamplighter Bo to give the letter to Sui if he did not return. Back side—Bo's later addition: 'Dispatched as written on the night of Frost-Month 19. Cen Yuan and Su Heng stayed behind so the apprentices could pass; neither returned.' Bo, dying of the cold fever the next winter, wax-sealed the letter with Li, marked: 'Give this to Sui when he is ready to ask about that year.'"
  },
  {
    "id": "bridge-inscription",
    "cat": "relic",
    "iconSet": "icons",
    "icon": 6,
    "unlockIndex": 1,
    "title": "断桥刻字与岑远刻刀",
    "titleEn": "Bridge Inscription and Cen Yuan’s Knife",
    "body": "苔林西外环断桥青石上留着抢修班组的凿痕「岑远、苏蘅，西三工段」和母亲画的双圈，石缝里刻着父亲岑远的工序字：「西三灯差一管，接上回家。」柄刻「岑」的崩刃管工刻刀是燧第 3 关在热管沟石龛里找到的，终章后记里它安放在万灯壁前的小木龛中。第 3 关那张双管草图（「主管堵了，辅路也能走热」）与第 7 关总图室改造档案附页对上了，成为接通旁管方案的第一块拼图。",
    "bodyEn": "On the bluestone of the broken west bridge are chisel marks—'Cen Yuan, Su Heng, West Section Three'—and Su Heng's twin circles. A line in the stone's seam reads: 'One pipe short. Hook it in and we go home.' The chipped pipe-engraving knife with 'Cen' on its handle, recovered from a pipe-trench niche, is later set in the small niche before the Wall of Lamps. Its paired-pipe sketch ('Block the main, and heat still runs the side way') later matches the retrofit archive page."
  },
  {
    "id": "whistle-note",
    "cat": "relic",
    "iconSet": "icons",
    "icon": 5,
    "unlockIndex": 4,
    "title": "旧铜哨与包哨纸",
    "titleEn": "The Old Whistle and Its Wrapping Note",
    "body": "长庚亲手做的铜哨，燧十岁生辰时收到，用一张领料单背面当包装纸包着，纸角写：「给燧：哨子吹得响，脚下更要稳。别老学你爹娘往险处跑。」燧十二岁那年连哨带纸落在云海矿队，长庚捡到收进随身工具包；封环夜撤离内闸外棚时工具包落进待命棚铁柜，三年没人动过。第 5 关铁柜在主线廊道里自动弹开，燧把包哨纸折好贴身收起，铜哨从此挂在腰间——第 11 关在露台吹响，第 12 关用它给三人打拍子。",
    "bodyEn": "A brass whistle Changgeng made for Sui's tenth birthday, wrapped in the back of a requisition slip bearing his note: 'Loud whistle, steady feet. Don't chase danger like your parents.' Sui lost it at the cloud-mine when he was twelve; Changgeng found it, kept it in his tool satchel, and left the satchel in a depot locker on the night of the sealing. The locker opens along Sui's route three years later. From then the whistle hangs at his belt—sounded on the terrace, and keeping time at the final push."
  },
  {
    "id": "valve-plate",
    "cat": "lore",
    "iconSet": "icons",
    "icon": 8,
    "unlockIndex": 7,
    "title": "潮律铭牌与泄压撑爪",
    "titleEn": "The Tide-Turn Plate and Safety Brace",
    "body": "古铸坊出厂铭牌刻着：「换档泄热无旁路则伤人；推到潮律，自锁落扣。」原厂总泄压阀与检修托杆撑爪一体联动：第 8 关推开金拱时门轴拉开泄压阀，腔体高压卸进储压腔，撑爪托住主杆底座。潮律标准扇齿轨自带分段棘爪，主杆每推过一颗棘齿，棘爪便落齿托住防坠；铜楔卡死的是旧的偏位档，切回潮律前必须由长庚亲手挑出铜楔。自锁弹簧扣只在潮律本位扣合——扣上以后，不再需要人手压杆。",
    "bodyEn": "The foundry plate reads: without venting heat a shift breaks pipes; at the Tide-Turn home position the catch locks itself. Relief valve and maintenance brace work as one assembly: opening the vault gate vents chamber pressure into the accumulator and drops the brace under the main lever. On the standard sector track, ratchet pawls catch each tooth the lever passes so it cannot spring back; Changgeng must still hook out the copper wedge that jammed the old offset notch. Only the Tide-Turn position engages the spring catch—and once it clicks, no human hand is needed to hold the lever."
  },
  {
    "id": "day-dial-lore",
    "cat": "lore",
    "iconSet": "icons",
    "icon": 11,
    "unlockIndex": 0,
    "title": "日晷环、苔脉与潮律",
    "titleEn": "The Day-Dial, Moss-Veins and the Tide-Turn",
    "body": "苔脉是菌丝与铜矿共生的网络，靠晨昏冷暖交替开花结「灯芯苔」籽榨灯油。日晷环正常档位「潮律」就是让昼夜重新转起来；三年前三条支管堵死、高热压顶，若泄压失控会烧毁苔脉根系并震塌山体，长庚才把它硬锁在偏离轨道的黄昏档。代价是热量聚在山顶腔内、山下外管失热结霜，苔脉三年不开花结籽。",
    "bodyEn": "The moss-veins are a symbiotic web of mycelium and copper ore that only flowers and seeds oil-bearing moss-caps through day-night temperature swings. The Tide-Turn is the Day-Dial's normal setting—letting day and night turn again. Three years ago, three clogged branch pipes trapped lethal heat in the ring's chamber; shifting blindly would have burned the root webs and brought the mountain down, so Changgeng jammed the ring into a dusk setting. Heat pooled at the peak, lower pipes frosted over, and the moss-veins stopped seeding."
  },
  {
    "id": "frost-husk",
    "cat": "bestiary",
    "iconSet": "frost",
    "icon": 0,
    "unlockIndex": 2,
    "title": "霜偶（Frost-husk）· 图鉴",
    "titleEn": "Frost-husk · Bestiary Entry",
    "body": "失温废铜管与石偶碎块在严寒里凝成的脆性躯壳，内腔浮着一点青白吸热核，本能趋近热源。驿路上现存的霜偶多在早年被打散或封在厚冰壳里休眠，你只能在苔窟与断墙边看到它们不动的冰壳残影；外荒黑驿仍有活动的霜偶游荡。灯匠旧武学的八向冲刺与下冲原本就是用来撞碎冰壳、打断它们扑击的身法——图鉴旁的动态帧记录了一只霜偶从蛰伏、蓄力前扑到碎裂崩解的全过程，留待日后再入雾外荒路时验证。",
    "bodyEn": "Brittle bodies condensed from supercooled copper pipes and stone rubble around a pale, heat-draining core. Most husks along the pilgrim roads were shattered or sealed in ice long ago—only motionless shells remain by the cavern walls, while active husks still roam the black outposts beyond the mist. The runner's old martial forms—eight-way dash and downward slam—were first practiced to crack ice shells and interrupt a lunge. The frames beside this entry record a husk's full cycle from dormancy through wind-up and lunge to shatter, kept ready for the roads beyond the fog."
  }
];

export interface ShopSkinItem {
  id: string;
  name: string;
  nameEn: string;
  costCoins: number;
  /** 仅作商店色卡展示，不对主角整体染色（保证浅色面具/靛蓝披风/暖橘围巾不变） */
  tintHex: string;
  /** 冲刺残影与脚步星火颜色（hex 字符串） */
  trailHex: string;
  /** 供 Phaser 粒子/残影使用的数值色 */
  trailHexNum: number;
  desc: string;
  descEn: string;
}

export const DEFAULT_SKIN_ID = 'default';

export const SHOP_SKINS: ShopSkinItem[] = [
  {
    "id": "dawn-orange",
    "name": "初霁橙",
    "nameEn": "First-Light Orange",
    "costCoins": 12,
    "tintHex": "#e8874f",
    "trailHex": "#ff9e4a",
    "trailHexNum": 16752202,
    "desc": "暖橘金的冲刺残影与脚步星火（只改光效，不改面具披风配色）。",
    "descEn": "Warm orange-gold dash afterimages and footstep sparks (recolors light effects only; mask, cloak and scarf stay unchanged)."
  },
  {
    "id": "moss-shadow",
    "name": "苔青影",
    "nameEn": "Moss Shadow",
    "costCoins": 12,
    "tintHex": "#6c9c63",
    "trailHex": "#9fd089",
    "trailHexNum": 10473609,
    "desc": "苔绿与青光的冲刺残影（只改光效，不改面具披风配色）。",
    "descEn": "Moss-green dash afterimages and sparks (recolors light effects only; mask, cloak and scarf stay unchanged)."
  },
  {
    "id": "frost-white",
    "name": "霜原白",
    "nameEn": "Frostwhite",
    "costCoins": 12,
    "tintHex": "#c9d4d8",
    "trailHex": "#bfe8f2",
    "trailHexNum": 12577010,
    "desc": "冰雾白的冲刺残影（只改光效，不改面具披风配色）。",
    "descEn": "Frost-mist dash afterimages and sparks (recolors light effects only; mask, cloak and scarf stay unchanged)."
  }
];

export interface ShopTrinketItem {
  id: string;
  name: string;
  nameEn: string;
  costCoins: number;
  /** story-icons.png 32×32 图标帧下标 */
  icon: number;
  desc: string;
  descEn: string;
}

export const SHOP_TRINKETS: ShopTrinketItem[] = [
  {
    "id": "trinket-lamp",
    "name": "纪念摆件：公灯",
    "nameEn": "Keepsake: Public Lamp",
    "costCoins": 4,
    "icon": 12,
    "desc": "外驿公灯微缩模型。摆在灯器小铺的橱窗里，纪念三处炉区重新送热的那一夜。",
    "descEn": "A miniature of the outer public lamps, displayed in the lamplighter shop window in memory of the night heat reached the outposts."
  },
  {
    "id": "trinket-shade",
    "name": "纪念摆件：旧灯罩",
    "nameEn": "Keepsake: Old Lampshade",
    "costCoins": 4,
    "icon": 13,
    "desc": "母灯罩裂了一道细纹仍没碎的那晚之后，灯匠照原样敲出的黄铜灯罩。",
    "descEn": "A brass lampshade hammered to match the original after the mother-lamp shade cracked a single line and held."
  },
  {
    "id": "trinket-rack",
    "name": "纪念摆件：铜哨架",
    "nameEn": "Keepsake: Whistle Stand",
    "costCoins": 4,
    "icon": 14,
    "desc": "柏叔铺子里老式的双柱木架，正好能挂住一只旧铜哨。",
    "descEn": "An old two-pegged wooden stand from Bo’s shop, sized for one well-used brass whistle."
  }
];

export const SHOP_TOTAL_COST: number =
  SHOP_SKINS.reduce((s, x) => s + x.costCoins, 0) + SHOP_TRINKETS.reduce((s, x) => s + x.costCoins, 0);

export function trinketById(id: string): ShopTrinketItem | undefined {
  return SHOP_TRINKETS.find((t) => t.id === id);
}

export function skinById(id: string): ShopSkinItem | undefined {
  return SHOP_SKINS.find((s) => s.id === id);
}
