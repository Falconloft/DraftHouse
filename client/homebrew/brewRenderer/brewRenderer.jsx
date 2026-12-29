/*eslint max-lines: ["warn", {"max": 300, "skipBlankLines": true, "skipComments": true}]*/
import brewRendererStylesUrl from './brewRenderer.less?url';
import headerNavStylesUrl from './headerNav/headerNav.less?url';
import './brewRenderer.less';
import React, { createContext, useContext, useState, useRef, useMemo, useEffect, useCallback } from 'react';
import _ from 'lodash';

import MarkdownLegacy from '@shared/markdownLegacy.js';
import { hbfm } from 'marked-hbfm';
import ErrorBar from './errorBar/errorBar.jsx';
import ToolBar  from './toolBar/toolBar.jsx';

//TODO: move to the brew renderer
import RenderWarnings from '@components/renderWarnings/renderWarnings.jsx';
import NotificationPopup from './notificationPopup/notificationPopup.jsx';
import Frame from 'react-frame-component';
import dedent from 'dedent';
import { printCurrentBrew } from '@shared/helpers.js';

import HeaderNav from './headerNav/headerNav.jsx';
import safeHTML from './safeHTML.js';

const PAGEBREAK_REGEX_V3 = /^(?=\\page(?:break)?(?: *{[^\n{}]*})?$)/m;
const PAGEBREAK_REGEX_LEGACY = /\\page(?:break)?/m;
const COLUMNBREAK_REGEX_LEGACY = /\\column(:?break)?/m;

const TOOLBAR_STATE_KEY = 'HB_renderer_toolbarState';
const EMPTY_PAGE_OBJECTS = [];
const SNAP_STEP_X = 0.01;
const SNAP_STEP_Y = 0.01;
const MIN_OBJECT_WIDTH = 0.05;
const MIN_OBJECT_HEIGHT = 0.02;
const RESIZE_HANDLES = [
	{ name: 'top-left', horizontal: -1, vertical: -1 },
	{ name: 'top-center', horizontal: 0, vertical: -1 },
	{ name: 'top-right', horizontal: 1, vertical: -1 },
	{ name: 'middle-left', horizontal: -1, vertical: 0 },
	{ name: 'middle-right', horizontal: 1, vertical: 0 },
	{ name: 'bottom-left', horizontal: -1, vertical: 1 },
	{ name: 'bottom-center', horizontal: 0, vertical: 1 },
	{ name: 'bottom-right', horizontal: 1, vertical: 1 }
];
const PageObjectSelectionContext = createContext({
	enableObjectSelection     : false,
	selectedObjectId          : null,
	pageObjects               : null,
	setSelectedObjectId       : ()=>{},
	onObjectPointerDown       : ()=>{},
	onObjectResizePointerDown : ()=>{}
});

const clamp = (value, min, max)=>Math.min(max, Math.max(min, value));

const getIframePoint = (pointerEvent, sourceWindow, frameWindow, frameElement)=>{
	if(sourceWindow === frameWindow)
		return { x: pointerEvent.clientX, y: pointerEvent.clientY };

	const frameRect = frameElement.getBoundingClientRect();
	const scaleX = frameRect.width / frameElement.offsetWidth;
	const scaleY = frameRect.height / frameElement.offsetHeight;
	if(!scaleX || !scaleY) return null;

	return {
		x : (pointerEvent.clientX - frameRect.left) / scaleX - frameElement.clientLeft,
		y : (pointerEvent.clientY - frameRect.top) / scaleY - frameElement.clientTop
	};
};

const INITIAL_CONTENT = dedent`
	<!DOCTYPE html><html><head>
	<title>Rendered Brew Content</title>
	<link href='/homebrew/bundle.css' type="text/css" rel='stylesheet' />
	<link href="${brewRendererStylesUrl}" rel="stylesheet" />
	<link href="${headerNavStylesUrl}" rel="stylesheet" />
	<base target="_top">
	</head><body style='overflow: hidden'><div></div></body></html>`;


//v=====----------------------< Brew Page Component >---------------------=====v//
const BrewPage = (props)=>{
	props = {
		contents : '',
		index    : 0,
		objects  : EMPTY_PAGE_OBJECTS,
		...props
	};
	const pageRef   = useRef(null);
	const cleanText = safeHTML(props.contents);
	const pageNum   = props.index + 1;
	const selection = useContext(PageObjectSelectionContext);

	useEffect(()=>{
		if(!pageRef.current) return;

		// Observer for tracking which pages are at least 30% visible in the iframe
		const visibleObserver = new IntersectionObserver(
			(entries)=>entries.forEach((entry)=>{
				props.onVisibilityChange(pageNum, entry.isIntersecting, false); // add/remove page from array of visible pages.
			}),
			{ threshold: .3, rootMargin: '0px 0px 0px 0px'  } // detect when >30% of page is within bounds.
		);

		// Observer for tracking the page at the center of the iframe.
		const centerObserver = new IntersectionObserver(
			(entries)=>entries.forEach((entry)=>{
				if(entry.isIntersecting)
					props.onVisibilityChange(pageNum, true, true); // Set this page as the center page
			}),
			{ threshold: 0, rootMargin: '-50% 0px -50% 0px' } // Detect when the page is at the center
		);

		// attach observers to each `.page`
		visibleObserver.observe(pageRef.current);
		centerObserver.observe(pageRef.current);
		return ()=>{
			visibleObserver.disconnect();
			centerObserver.disconnect();
		};
	}, []);

	const positionStyle = (object)=>({
		position  : 'absolute',
		left      : `${object.x * 100}%`,
		top       : `${object.y * 100}%`,
		width     : `${object.width * 100}%`,
		height    : `${object.height * 100}%`,
		transform : object.rotation ? `rotate(${object.rotation}deg)` : undefined,
		zIndex    : object.zIndex ?? 0,
		display   : object.visible === false ? 'none' : undefined,
		boxSizing : 'border-box'
	});

	const getObjectProps = (object, className)=>({
		id        : selection.enableObjectSelection ? `pageObject-${object.page}-${object.id}` : undefined,
		className : [
			className,
			selection.enableObjectSelection && 'pageObject--selectable',
			selection.enableObjectSelection && selection.selectedObjectId === object.id && 'pageObject--selected',
			selection.enableObjectSelection && selection.selectedObjectId === object.id && !object.locked && 'pageObject--draggable'
		].filter(Boolean).join(' '),
		onClick : selection.enableObjectSelection
			? ()=>selection.setSelectedObjectId(object.id)
			: undefined,
		onPointerDown : selection.enableObjectSelection
			? (event)=>selection.onObjectPointerDown(object, event)
			: undefined
	});

	const renderPageObject = (object)=>{
		if(object.type === 'text' && object.textBox) {
			const textBox = object.textBox;
			const verticalAlign = {
				top    : 'flex-start',
				middle : 'center',
				bottom : 'flex-end'
			}[textBox.verticalAlign] || 'flex-start';

			return <div
				key={object.id}
				{...getObjectProps(object, 'pageObject pageObject--text')}
				style={{
					...positionStyle(object),
					display       : object.visible === false ? 'none' : 'flex',
					fontFamily    : textBox.fontFamily || 'sans-serif',
					fontSize      : `${textBox.fontSize ?? 12}pt`,
					fontWeight    : textBox.fontWeight || 'normal',
					fontStyle     : textBox.fontStyle || 'normal',
					color         : textBox.color || '#000000',
					textAlign     : textBox.align || 'left',
					alignItems    : verticalAlign,
					padding       : `${textBox.padding ?? 0}pt`
				}}
			>{textBox.content || ''}</div>;
		}

		if(object.type === 'image' && object.image?.src) {
			return <img
				key={object.id}
				{...getObjectProps(object, 'pageObject pageObject--image')}
				src={object.image.src}
				alt={object.image.alt || ''}
				draggable={selection.enableObjectSelection ? false : undefined}
				style={{
					...positionStyle(object),
					objectFit : object.image.fit || 'contain'
				}}
			/>;
		}

		if(object.type === 'shape' && object.shape) {
			const shape = object.shape;
			const common = {
				fill            : shape.fill || 'transparent',
				stroke          : shape.stroke || '#000000',
				strokeWidth     : shape.strokeWidth ?? 1,
				vectorEffect    : 'non-scaling-stroke'
			};
			let shapeElement;

			if(shape.kind === 'rect') {
				shapeElement = <rect x='0' y='0' width='100' height='100' {...common} />;
			} else if(shape.kind === 'ellipse') {
				shapeElement = <ellipse cx='50' cy='50' rx='50' ry='50' {...common} />;
			} else if(shape.kind === 'line') {
				shapeElement = <line x1='0' y1='0' x2='100' y2='100' {...common} />;
			}

			return <svg
				key={object.id}
				{...getObjectProps(object, 'pageObject pageObject--shape')}
				viewBox='0 0 100 100'
				preserveAspectRatio='none'
				style={positionStyle(object)}
			>{shapeElement}</svg>;
		}

		return null;
	};

	const renderResizeControls = (object)=>{
		if(!selection.enableObjectSelection ||
			selection.selectedObjectId !== object.id ||
			object.locked) {
			return null;
		}

		return <div
			key={`${object.id}-resize`}
			className='pageObjectResizeBox'
			style={{ ...positionStyle(object), zIndex: 2147483647 }}
			aria-hidden='true'
			onClick={(event)=>event.stopPropagation()}
		>
			{RESIZE_HANDLES.map((handle)=><div
				key={handle.name}
				className={`pageObjectResizeHandle pageObjectResizeHandle--${handle.name}`}
				style={{
					left      : `${(handle.horizontal + 1) * 50}%`,
					top       : `${(handle.vertical + 1) * 50}%`,
					transform : 'translate(-50%, -50%)'
				}}
				onPointerDown={(event)=>selection.onObjectResizePointerDown(object, handle, event)}
			/>)}
		</div>;
	};

	const handlePageClick = (event)=>{
		if(selection.enableObjectSelection && !event.target.closest?.('.pageObjectLayer .pageObject'))
			selection.setSelectedObjectId(null);
	};
	const pageObjects = Array.isArray(selection.pageObjects)
		? selection.pageObjects.filter((object)=>object.page === pageNum)
		: props.objects;

	return <div className={props.className} id={`p${props.index + 1}`} data-index={props.index} ref={pageRef} style={props.style} {...props.attributes} onClick={handlePageClick}>
	         <div className='columnWrapper' dangerouslySetInnerHTML={{ __html: cleanText }} />
	         <div className='pageObjectLayer'>
	           {pageObjects.map(renderPageObject)}
	           {pageObjects.map(renderResizeControls)}
	         </div>
	       </div>;
};


//v=====--------------------< Brew Renderer Component >-------------------=====v//
let renderedPages = [];
const pageTemplates = [];
let rawPages      = [];

const BrewRenderer = (props)=>{
	props = {
		text                        : '',
		style                       : '',
		pageObjects                 : EMPTY_PAGE_OBJECTS,
		renderer                    : 'legacy',
		lang                        : '',
		errors                      : [],
		currentEditorCursorPageNum  : 1,
		themeBundle                 : {},
		enableObjectSelection       : false,
		onPageObjectPositionChange  : undefined,
		onPageObjectDimensionChange : undefined,
		onPageChange                : ()=>{},
		...props
	};

	const pagesRef = useRef(null);
	const pageObjectsRef = useRef();

	const [visiblePages, setVisiblePages] = useState([]);
	const [centerPage, setCenterPage] = useState(1);
	const [headerState, setHeaderState] = useState(false);
	const [selectedObjectId, setSelectedObjectId] = useState(null);
	const activeDragRef = useRef(null);

	const [state, setState] = useState({
		isMounted  : false,
		visibility : 'hidden'
	});

	const [displayOptions, setDisplayOptions] = useState({
		zoomLevel    : 100,
		spread       : 'single',
		startOnRight : true,
		pageShadows  : true,
		rowGap       : 5,
		columnGap    : 10,
	});

	//useEffect to store or gather toolbar state from storage
	useEffect(()=>{
		const toolbarState = JSON.parse(window.localStorage.getItem(TOOLBAR_STATE_KEY));
		toolbarState &&	setDisplayOptions(toolbarState);
	}, []);

	useEffect(()=>{
		if(!props.enableObjectSelection)
			setSelectedObjectId(null);
		activeDragRef.current?.cancel();
	}, [props.enableObjectSelection]);

	useEffect(()=>{
		const cancelActiveDrag = ()=>activeDragRef.current?.cancel();
		document.addEventListener('print:startprep', cancelActiveDrag);
		window.addEventListener('beforeprint', cancelActiveDrag);
		return ()=>{
			document.removeEventListener('print:startprep', cancelActiveDrag);
			window.removeEventListener('beforeprint', cancelActiveDrag);
			cancelActiveDrag();
		};
	}, []);

	const handleObjectPointerDown = useCallback((object, event)=>{
		if(!props.enableObjectSelection ||
			selectedObjectId !== object.id ||
			object.locked ||
			event.button !== 0 ||
			event.isPrimary === false ||
			activeDragRef.current ||
			typeof props.onPageObjectPositionChange !== 'function') {
			return;
		}

		const target = event.currentTarget;
		const pageObjectLayer = target.closest('.pageObjectLayer');
		const pageRect = pageObjectLayer?.getBoundingClientRect();
		const frameWindow = target.ownerDocument.defaultView;
		const frameElement = frameWindow?.frameElement;
		if(!pageRect?.width || !pageRect.height || !frameWindow || !frameElement) return;

		const pointerId = event.pointerId;
		const startClientX = event.clientX;
		const startClientY = event.clientY;
		const parsedLeft = Number.parseFloat(target.style.left) / 100;
		const parsedTop = Number.parseFloat(target.style.top) / 100;
		const startX = Number.isFinite(parsedLeft) ? parsedLeft : object.x;
		const startY = Number.isFinite(parsedTop) ? parsedTop : object.y;
		const originalLeft = target.style.left;
		const originalTop = target.style.top;
		const drag = {
			x      : startX,
			y      : startY,
			cancel : null
		};

		if(typeof target.setPointerCapture === 'function')
			target.setPointerCapture(pointerId);

		const updatePreview = (pointerEvent, sourceWindow)=>{
			const point = getIframePoint(pointerEvent, sourceWindow, frameWindow, frameElement);
			if(!point) return;

			const x = startX + (point.x - startClientX) / pageRect.width;
			const y = startY + (point.y - startClientY) / pageRect.height;
			const shouldSnap = object.type === 'textFrame' || object.type === 'text' || pointerEvent.shiftKey;

			drag.x = clamp(shouldSnap ? Math.round(x / SNAP_STEP_X) * SNAP_STEP_X : x, 0, 1 - object.width);
			drag.y = clamp(shouldSnap ? Math.round(y / SNAP_STEP_Y) * SNAP_STEP_Y : y, 0, 1 - object.height);
			target.style.left = `${drag.x * 100}%`;
			target.style.top = `${drag.y * 100}%`;
		};

		const removeListeners = ()=>{
			frameWindow.removeEventListener('pointermove', handleFrameMove);
			frameWindow.removeEventListener('pointerup', handleFrameUp);
			frameWindow.removeEventListener('pointercancel', handleCancel);
			frameWindow.removeEventListener('beforeprint', handleCancel);
			target.removeEventListener('lostpointercapture', handleCancel);
			if(frameWindow !== window) {
				window.removeEventListener('pointermove', handleParentMove);
				window.removeEventListener('pointerup', handleParentUp);
				window.removeEventListener('pointercancel', handleCancel);
				window.removeEventListener('blur', handleCancel);
			}
		};

		const cleanup = (restoreOriginal)=>{
			if(activeDragRef.current !== drag) return;
			activeDragRef.current = null;
			removeListeners();
			target.classList.remove('pageObject--dragging');
			if(restoreOriginal) {
				target.style.left = originalLeft;
				target.style.top = originalTop;
			}
			if(target.hasPointerCapture?.(pointerId))
				target.releasePointerCapture(pointerId);
		};

		const handleFrameMove = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== drag) return;
			if(pointerEvent.cancelable) pointerEvent.preventDefault();
			updatePreview(pointerEvent, frameWindow);
		};
		const handleParentMove = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== drag) return;
			if(pointerEvent.cancelable) pointerEvent.preventDefault();
			updatePreview(pointerEvent, window);
		};
		const handleFrameUp = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== drag) return;
			updatePreview(pointerEvent, frameWindow);
			const { x, y } = drag;
			cleanup(false);
			if(x !== startX || y !== startY)
				props.onPageObjectPositionChange(object.id, { x, y });
		};
		const handleParentUp = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== drag) return;
			updatePreview(pointerEvent, window);
			const { x, y } = drag;
			cleanup(false);
			if(x !== startX || y !== startY)
				props.onPageObjectPositionChange(object.id, { x, y });
		};
		const handleCancel = (pointerEvent)=>{
			if(pointerEvent?.pointerId !== undefined && pointerEvent.pointerId !== pointerId) return;
			cleanup(true);
		};

		drag.cancel = ()=>cleanup(true);
		activeDragRef.current = drag;
		target.classList.add('pageObject--dragging');
		frameWindow.addEventListener('pointermove', handleFrameMove, { passive: false });
		frameWindow.addEventListener('pointerup', handleFrameUp);
		frameWindow.addEventListener('pointercancel', handleCancel);
		frameWindow.addEventListener('beforeprint', handleCancel);
		target.addEventListener('lostpointercapture', handleCancel);
		if(frameWindow !== window) {
			window.addEventListener('pointermove', handleParentMove, { passive: false });
			window.addEventListener('pointerup', handleParentUp);
			window.addEventListener('pointercancel', handleCancel);
			window.addEventListener('blur', handleCancel);
		}
	}, [props.enableObjectSelection, props.onPageObjectPositionChange, selectedObjectId]);

	const handleObjectResizePointerDown = useCallback((object, handle, event)=>{
		if(!props.enableObjectSelection ||
			selectedObjectId !== object.id ||
			object.locked ||
			event.button !== 0 ||
			event.isPrimary === false ||
			activeDragRef.current ||
			typeof props.onPageObjectDimensionChange !== 'function') {
			return;
		}

		event.preventDefault();
		event.stopPropagation();

		const handleElement = event.currentTarget;
		const controlsElement = handleElement.parentElement;
		const pageObjectLayer = controlsElement?.closest('.pageObjectLayer');
		const objectElement = [...(pageObjectLayer?.querySelectorAll('.pageObject') || [])]
			.find((element)=>element.id === `pageObject-${object.page}-${object.id}`);
		const pageRect = pageObjectLayer?.getBoundingClientRect();
		const frameWindow = handleElement.ownerDocument.defaultView;
		const frameElement = frameWindow?.frameElement;
		if(!objectElement || !pageRect?.width || !pageRect.height || !frameWindow || !frameElement) return;

		const pointerId = event.pointerId;
		const startClientX = event.clientX;
		const startClientY = event.clientY;
		const startX = object.x;
		const startY = object.y;
		const startWidth = object.width;
		const startHeight = object.height;
		const originalStyles = [objectElement, controlsElement].map((element)=>({
			element,
			left   : element.style.left,
			top    : element.style.top,
			width  : element.style.width,
			height : element.style.height
		}));
		const resize = {
			x      : startX,
			y      : startY,
			width  : startWidth,
			height : startHeight,
			cancel : null
		};

		if(typeof handleElement.setPointerCapture === 'function')
			handleElement.setPointerCapture(pointerId);

		const updateResizePreview = (pointerEvent, sourceWindow)=>{
			const point = getIframePoint(pointerEvent, sourceWindow, frameWindow, frameElement);
			if(!point) return;

			const deltaX = (point.x - startClientX) / pageRect.width;
			const deltaY = (point.y - startClientY) / pageRect.height;
			if(deltaX === 0 && deltaY === 0) return;

			const anchorX = handle.horizontal < 0 ? startX + startWidth : startX;
			const anchorY = handle.vertical < 0 ? startY + startHeight : startY;
			const maxWidth = handle.horizontal < 0 ? anchorX : 1 - anchorX;
			const maxHeight = handle.vertical < 0 ? anchorY : 1 - anchorY;
			const minWidth = Math.min(MIN_OBJECT_WIDTH, maxWidth);
			const minHeight = Math.min(MIN_OBJECT_HEIGHT, maxHeight);

			let width = handle.horizontal === 0
				? startWidth
				: startWidth + handle.horizontal * deltaX;
			let height = handle.vertical === 0
				? startHeight
				: startHeight + handle.vertical * deltaY;
			width = handle.horizontal === 0 ? width : clamp(width, minWidth, maxWidth);
			height = handle.vertical === 0 ? height : clamp(height, minHeight, maxHeight);

			const isTextFrame = object.type === 'textFrame' || object.type === 'text';
			if(isTextFrame) {
				if(handle.horizontal !== 0)
					width = clamp(Math.round(width / SNAP_STEP_X) * SNAP_STEP_X, minWidth, maxWidth);
				if(handle.vertical !== 0)
					height = clamp(Math.round(height / SNAP_STEP_Y) * SNAP_STEP_Y, minHeight, maxHeight);
			}

			const keepAspectRatio = handle.horizontal !== 0 &&
				handle.vertical !== 0 &&
				startWidth > 0 &&
				startHeight > 0 &&
				(object.type === 'image' || pointerEvent.shiftKey);
			if(keepAspectRatio) {
				const widthScale = width / startWidth;
				const heightScale = height / startHeight;
				const scale = Math.abs(widthScale - 1) >= Math.abs(heightScale - 1)
					? widthScale
					: heightScale;
				const minScale = Math.max(minWidth / startWidth, minHeight / startHeight);
				const maxScale = Math.min(maxWidth / startWidth, maxHeight / startHeight);
				const clampedScale = clamp(scale, minScale, maxScale);
				width = startWidth * clampedScale;
				height = startHeight * clampedScale;
			}

			resize.x = handle.horizontal < 0 ? startX + startWidth - width : startX;
			resize.y = handle.vertical < 0 ? startY + startHeight - height : startY;
			resize.width = width;
			resize.height = height;

			for (const { element } of originalStyles) {
				element.style.left = `${resize.x * 100}%`;
				element.style.top = `${resize.y * 100}%`;
				element.style.width = `${resize.width * 100}%`;
				element.style.height = `${resize.height * 100}%`;
			}
		};

		const removeListeners = ()=>{
			frameWindow.removeEventListener('pointermove', handleFrameMove);
			frameWindow.removeEventListener('pointerup', handleFrameUp);
			frameWindow.removeEventListener('pointercancel', handleCancel);
			frameWindow.removeEventListener('beforeprint', handleCancel);
			handleElement.removeEventListener('lostpointercapture', handleCancel);
			if(frameWindow !== window) {
				window.removeEventListener('pointermove', handleParentMove);
				window.removeEventListener('pointerup', handleParentUp);
				window.removeEventListener('pointercancel', handleCancel);
				window.removeEventListener('blur', handleCancel);
			}
		};

		const cleanup = (restoreOriginal)=>{
			if(activeDragRef.current !== resize) return;
			activeDragRef.current = null;
			removeListeners();
			if(restoreOriginal) {
				for (const { element, left, top, width, height } of originalStyles) {
					element.style.left = left;
					element.style.top = top;
					element.style.width = width;
					element.style.height = height;
				}
			}
			if(handleElement.hasPointerCapture?.(pointerId))
				handleElement.releasePointerCapture(pointerId);
		};

		const handleFrameMove = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== resize) return;
			if(pointerEvent.cancelable) pointerEvent.preventDefault();
			updateResizePreview(pointerEvent, frameWindow);
		};
		const handleParentMove = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== resize) return;
			if(pointerEvent.cancelable) pointerEvent.preventDefault();
			updateResizePreview(pointerEvent, window);
		};
		const handleFrameUp = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== resize) return;
			updateResizePreview(pointerEvent, frameWindow);
			const { x, y, width, height } = resize;
			cleanup(false);
			if(x !== startX || y !== startY || width !== startWidth || height !== startHeight)
				props.onPageObjectDimensionChange(object.id, { x, y, width, height });
		};
		const handleParentUp = (pointerEvent)=>{
			if(pointerEvent.pointerId !== pointerId || activeDragRef.current !== resize) return;
			updateResizePreview(pointerEvent, window);
			const { x, y, width, height } = resize;
			cleanup(false);
			if(x !== startX || y !== startY || width !== startWidth || height !== startHeight)
				props.onPageObjectDimensionChange(object.id, { x, y, width, height });
		};
		const handleCancel = (pointerEvent)=>{
			if(pointerEvent?.pointerId !== undefined && pointerEvent.pointerId !== pointerId) return;
			cleanup(true);
		};

		resize.cancel = ()=>cleanup(true);
		activeDragRef.current = resize;
		frameWindow.addEventListener('pointermove', handleFrameMove, { passive: false });
		frameWindow.addEventListener('pointerup', handleFrameUp);
		frameWindow.addEventListener('pointercancel', handleCancel);
		frameWindow.addEventListener('beforeprint', handleCancel);
		handleElement.addEventListener('lostpointercapture', handleCancel);
		if(frameWindow !== window) {
			window.addEventListener('pointermove', handleParentMove, { passive: false });
			window.addEventListener('pointerup', handleParentUp);
			window.addEventListener('pointercancel', handleCancel);
			window.addEventListener('blur', handleCancel);
		}
	}, [props.enableObjectSelection, props.onPageObjectDimensionChange, selectedObjectId]);

	if(props.renderer == 'legacy') {
		rawPages = props.text.split(PAGEBREAK_REGEX_LEGACY);
	} else {
		rawPages = props.text.split(PAGEBREAK_REGEX_V3);
	}

	const handlePageVisibilityChange = (pageNum, isVisible, isCenter)=>{
		setVisiblePages((prev)=>{
			const updatedVisiblePages = new Set(prev);
			isVisible ? updatedVisiblePages.add(pageNum) : updatedVisiblePages.delete(pageNum);
			return [...updatedVisiblePages].sort((a, b)=>a - b);
		});

		if(isCenter) {
			setCenterPage(pageNum);
			props.onPageChange(pageNum);
		}
	};

	const isInView = (index)=>{
		if(!state.isMounted)
			return false;

		if(index == props.currentEditorCursorPageNum - 1)	//Already rendered before this step
			return false;

		if(Math.abs(index - centerPage - 1) <= 3)
			return true;

		return false;
	};

	const renderDummyPage = (index)=><div className='phb page' id={`p${index + 1}`} key={index}>
		<i className='fas fa-spinner fa-spin' />
	</div>;

	const renderStyle = ()=>{
		const themeStyles = props.themeBundle?.joinedStyles ?? '<style>@import url("/themes/V3/Blank/style.css");</style>';
		const cleanStyle = safeHTML(`${themeStyles} \n\n <style> ${props.style} </style>`);
		return <div style={{ display: 'none' }} dangerouslySetInnerHTML={{ __html: cleanStyle }} />;
	};

	const renderPage = (pageText, index)=>{
		const objects = Array.isArray(props.pageObjects)
			? props.pageObjects.filter((object)=>object.page === index + 1)
			: EMPTY_PAGE_OBJECTS;

		let styles = {
			...(!displayOptions.pageShadows ? { boxShadow: 'none' } : {})
			// Add more conditions as needed
		};
		let classes    = 'page';
		let attributes = {};

		if(props.renderer == 'legacy') {
			pageText.replace(COLUMNBREAK_REGEX_LEGACY, '```\n````\n'); // Allow Legacy brews to use `\column(break)`
			const html = MarkdownLegacy.render(pageText);

			return <BrewPage className='page phb' index={index} key={index} contents={html} style={styles} objects={objects} onVisibilityChange={handlePageVisibilityChange} />;
		} else {
			if(pageText.startsWith('\\page')) {
				const firstLineTokens  = hbfm.marked.lexer(pageText.split('\n', 1)[0])[0].tokens;
				const injectedTags = firstLineTokens?.find((obj)=>obj.injectedTags !== undefined)?.injectedTags;
				if(injectedTags) {
					styles     = { ...styles, ...injectedTags.styles };
					styles     = _.mapKeys(styles, (v, k)=>k.startsWith('--') ? k : _.camelCase(k)); // Convert CSS to camelCase for React
					classes    = [classes, injectedTags.classes].join(' ').trim();
					attributes = injectedTags.attributes;
					if(global.enablev4) {
						if(attributes && Object.hasOwn(attributes, 'hbtemplate')) {
							pageTemplates[index] = attributes['hbtemplate'];
						}
					}
				}
				if(global.enablev4) {
					// If we don't have a template for this page, look backwards until one is found or the first page.
					if(!pageTemplates[index]) {
						for (let i=index;i>=0; i--) {
							// If one is found, add the template attribute
							if(pageTemplates[i]) attributes['hbtemplate'] = pageTemplates[i];
						}
					}
				}
				pageText = pageText.includes('\n') ? pageText.substring(pageText.indexOf('\n') + 1) : ''; // Remove the \page line
			}

			// DO NOT REMOVE!!! REQUIRED FOR BACKWARDS COMPATIBILITY WITH NON-UPGRADABLE VERSIONS OF CHROME.
			pageText += `\n\n&nbsp;\n\\column\n&nbsp;`; //Artificial column break at page end to emulate column-fill:auto (until `wide` is used, when column-fill:balance will reappear)

			const html = hbfm.render(pageText, index);

			return <BrewPage className={classes} index={index} key={index} contents={html} style={styles} attributes={attributes} objects={objects} onVisibilityChange={handlePageVisibilityChange} />;
		}
	};

	const renderPages = ()=>{
		if(props.errors?.length)
			return renderedPages;

		if(pageObjectsRef.current !== props.pageObjects) {
			renderedPages.length = 0;
			pageObjectsRef.current = props.pageObjects;
		}

		if(rawPages.length != renderedPages.length) { // Re-render all pages when page count changes
			renderedPages.length = 0;
			pageTemplates.length = 0;
		}

		// Render currently-edited page first so cross-page effects (variables, links) can propagate out first
		if(rawPages.length > props.currentEditorCursorPageNum -1)
			renderedPages[props.currentEditorCursorPageNum - 1] = renderPage(rawPages[props.currentEditorCursorPageNum - 1], props.currentEditorCursorPageNum - 1);

		_.forEach(rawPages, (page, index)=>{
			if((isInView(index) || !renderedPages[index]) && typeof window !== 'undefined'){
				renderedPages[index] = renderPage(page, index); // Render any page not yet rendered, but only re-render those in PPR range
			}
		});
		return renderedPages;
	};

	const handleControlKeys = (e)=>{
		if(!(e.ctrlKey || e.metaKey)) return;
		const P_KEY = 80;
		if(e.keyCode == P_KEY && props.allowPrint) printCurrentBrew();
		if(e.keyCode == P_KEY) {
			e.stopPropagation();
			e.preventDefault();
		}
	};

	const scrollToHash = (hash)=>{
		if(!hash) return;

		const iframeDoc = document.getElementById('BrewRenderer').contentDocument;
		let anchor = iframeDoc.querySelector(hash);

		if(anchor) {
			anchor.scrollIntoView({ behavior: 'smooth' });
		} else {
			// Use MutationObserver to wait for the element if it's not immediately available
			new MutationObserver((mutations, obs)=>{
				anchor = iframeDoc.querySelector(hash);
				if(anchor) {
					anchor.scrollIntoView({ behavior: 'smooth' });
					obs.disconnect();
				}
			}).observe(iframeDoc, { childList: true, subtree: true });
		}
	};

	const frameDidMount = ()=>{	//This triggers when iFrame finishes internal "componentDidMount"
		scrollToHash(window.location.hash);

		window.addEventListener('hashchange', ()=>scrollToHash(window.location.hash));

		setTimeout(()=>{   //We still see a flicker where the style isn't applied yet, so wait 100ms before showing iFrame
			renderPages(); //Make sure page is renderable before showing
			setState((prevState)=>({
				...prevState,
				isMounted  : true,
				visibility : 'visible'
			}));
		}, 100);
	};

	const emitClick = ()=>{ // Allow clicks inside iFrame to interact with dropdowns, etc. from outside
		if(!window || !document) return;
		document.dispatchEvent(new MouseEvent('click'));
	};

	const handleDisplayOptionsChange = (newDisplayOptions)=>{
		setDisplayOptions(newDisplayOptions);
		localStorage.setItem(TOOLBAR_STATE_KEY, JSON.stringify(newDisplayOptions));
	};

	const pagesStyle = {
		zoom      : `${displayOptions.zoomLevel}%`,
		columnGap : `${displayOptions.columnGap}px`,
		rowGap    : `${displayOptions.rowGap}px`
	};

	const renderedStyle = useMemo(()=>renderStyle(), [props.style, props.themeBundle]);
	renderedPages = useMemo(()=>renderPages(), [props.text, props.pageObjects, centerPage, displayOptions]);
	const pageObjectSelection = useMemo(()=>({
		enableObjectSelection     : props.enableObjectSelection,
		selectedObjectId          : selectedObjectId,
		pageObjects               : props.pageObjects,
		setSelectedObjectId,
		onObjectPointerDown       : handleObjectPointerDown,
		onObjectResizePointerDown : handleObjectResizePointerDown
	}), [props.enableObjectSelection, props.pageObjects, selectedObjectId, handleObjectPointerDown, handleObjectResizePointerDown]);

	return (
		<>
			{/*render dummy page while iFrame is mounting.*/}
			{!state.isMounted
				? <div className='brewRenderer'>
					<div className='pages'>
						{renderDummyPage(1)}
					</div>
				</div>
				: null}

			<ErrorBar errors={props.errors} />
			<div className='popups'>
				<RenderWarnings />
				<NotificationPopup />
			</div>

			<ToolBar displayOptions={displayOptions} onDisplayOptionsChange={handleDisplayOptionsChange} visiblePages={visiblePages.length > 0 ? visiblePages : [centerPage]} totalPages={rawPages.length} headerState={headerState} setHeaderState={setHeaderState}/>

			{/*render in iFrame so broken code doesn't crash the site.*/}
			<PageObjectSelectionContext.Provider value={pageObjectSelection}>
				<Frame id='BrewRenderer'  title='Rendered Brew Content' initialContent={INITIAL_CONTENT}
					style={{ width: '100%', height: '100%', visibility: state.visibility }}
					contentDidMount={frameDidMount}
					onClick={emitClick}
					sandbox='allow-same-origin allow-modals allow-top-navigation'
				>
					<div className='brewRenderer'
						onKeyDown={handleControlKeys}
						tabIndex={-1}
					>

						{/* Apply CSS from Style tab and render pages from Markdown tab */}
						{state.isMounted
							&&
							<>
								{renderedStyle}
								<div className={`pages ${displayOptions.startOnRight ? 'recto' : 'verso'}	${displayOptions.spread}`} lang={`${props.lang || 'en'}`} style={pagesStyle} ref={pagesRef}>
									{renderedPages}
								</div>
							</>
						}
					</div>
					{headerState ? <HeaderNav ref={pagesRef} /> : <></>}
				</Frame>
			</PageObjectSelectionContext.Provider>
		</>
	);
};

export default BrewRenderer;
