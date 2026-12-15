import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Search, Edit, Trash2, Upload, Download, CloudUpload } from 'lucide-react';
import axios from 'axios';
import MenuCategoryTree from './Tree&CategoryManage/MenuCategoryTree';
import MenuImagePreview, { imageCache } from './Tree&CategoryManage/MenuImagePreview';
import UniversalAddModal from '../../utils/Modals/UniversalAddModal';
import UniversalEditModal from '../../utils/Modals/UniversalEditModal';
import UniversalBulkUpdateModal from '../../utils/Modals/UniversalBulkUpdateModal';
import { jwtDecode } from "jwt-decode";
import { getMenuConfig } from '../../utils/menuConfigResolver';
import MenuConfigModal from '../../utils/Modals/MenuConfigModal';
import { menuCache } from '../../utils/Menu-utils/menuCache';
import { getDietaryFromSlug, isItemActive, toSlugSegment, isPackagingCategoryId,buildRentalTier} from '../../utils/Menu-utils/menuUtils';
import {useDietaryTypes, useTimings, useZoneConfig, useMenuData} from '../../utils/Menu-utils/useMenuData';
import MenuExcelTools from './MenuExcelTools';
import { IoSettingsOutline } from "react-icons/io5";
import HRSelect from '../../utils/styles/HRSelect';

const MenuManagement = ({ clientId, token,screenIds, userId, realm }) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef(null);
  const [inventoryIds, setInventoryIds] = useState([]);

  const [addonSubcategories, setAddonSubcategories] = useState([]);
  const [allAddonItems, setAllAddonItems] = useState([]);
  const { dietaryOptions, dietaryColorMap } = useDietaryTypes({ clientId, token });
  const { timingOptions }                   = useTimings({ clientId, token });
  const { sections, zones }                 = useZoneConfig({ clientId, token });
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [sidebarCategories, setSidebarCategories] = useState([]);
  const savedCategoryRef = useRef(localStorage.getItem("menu_selected_category"));
  const [showMenuConfig, setShowMenuConfig] = useState(false);
  const [timeTick, setTimeTick] = useState(Date.now());
  const isAddingItemRef = useRef(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const menuConfig = React.useMemo(() => {
    if (!clientId) return null;
    return getMenuConfig(clientId);
  }, [clientId]);

  const { addons } = getMenuConfig(clientId);

  const normalizedRealm = (realm || '').toLowerCase();
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [units, setUnits] = useState([]);
  const [duplicateCodeAlert, setDuplicateCodeAlert] = useState(null);
  const [newItemImage, setNewItemImage] = useState(null);
  const [newItemImageUrl, setNewItemImageUrl] = useState('');
  const [editItemImage, setEditItemImage] = useState(null);
  const [editItemImageUrl, setEditItemImageUrl] = useState('');
  const [importSuccess, setImportSuccess] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [newItem, setNewItem] = useState({
    name: '', description: '', category_id: '', unit_price: '',
    discount: '', code: '', unit: '', serving_quantity: "", serving_unit: "", line_item_id: []
  });

  const [selectedRows, setSelectedRows] = useState([]);
  const [selectAllChecked, setSelectAllChecked] = useState(false);
  const [bulkEditData, setBulkEditData] = useState({});
  const quickCatRef = useRef(null);
  const [selectedZone, setSelectedZone] = useState("");
  const [selectedSection, setSelectedSection] = useState("");
  const [zoneConfigId, setZoneConfigId] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [selectedDietary, setSelectedDietary] = useState(null); 
  const {menuItems,allMenuItemsRaw,categories,categoriesFlat,dieterySubCategories,dedupedMenuItems,requiredScreenId,loading,
    refetch: fetchData} = useMenuData({clientId,token,menuConfig,zoneConfigId,includeAllRaw: true,});

  useEffect(() => {
    try {
      const decoded = jwtDecode(token);
      setCurrentUserId(decoded?.user_id || null);
    } catch { console.warn("JWT decode failed"); }
  }, [token]);
  // Detect combo category: any category whose name (or any ancestor) contains "combo"
  const isComboCategory = React.useMemo(() => {
    if (!selectedCategoryId || !categoriesFlat?.length) return false;
    let currentId = selectedCategoryId;
    const visited = new Set();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const cat = categoriesFlat.find(c => c.id === currentId);
      if (!cat) break;
      if ((cat.name || '').toLowerCase().includes('combo')) return true;
      currentId = cat.parentId ?? null;
    }
    return false;
  }, [selectedCategoryId, categoriesFlat]);

// Counts only non-packaging linked items — used for the "+N add-ons" badge
const getNonPackagingAddonCount = useCallback((item) => {
  if (!item.line_item_id?.length) return 0;
  return item.line_item_id.filter(id => {
    const linked =
      allMenuItemsRaw.find(mi => Number(mi.id) === Number(id) && (mi.zone_config_id === 0 || mi.zone_config_id == null))
      || allMenuItemsRaw.find(mi => Number(mi.id) === Number(id));
    if (!linked) return true;
    return !isPackagingCategoryId(linked.category_id, categoriesFlat);
  }).length;
}, [allMenuItemsRaw, categoriesFlat]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeTick(Date.now()); // triggers re-render
    }, 60000); // every 1 minute
    return () => clearInterval(interval);
  }, []);


  useEffect(() => {
    if (!selectedZone || !selectedSection) return;

    const found = sections.find(s => s.zone === selectedZone && s.section === selectedSection);
    if (found) {setZoneConfigId(found.id);}
  }, [selectedZone, selectedSection, sections]);

  // ─── Get top-level section name dynamically ─────────────────────────
  const getTopLevelSection = useCallback((categoryId) => {
    if (!categoryId || !categoriesFlat.length || !menuConfig) return null;
    const rootNode = categoriesFlat.find(
      c =>
        c.name.toLowerCase() === menuConfig.root.toLowerCase() ||
        c.id.toLowerCase() === menuConfig.root.toLowerCase()
    );

    if (!rootNode) return null;

    let current = categoriesFlat.find(c => c.id === categoryId);

    while (current && current.parentId) {
      if (current.parentId === rootNode.id) {
        return current.name;
      }
      current = categoriesFlat.find(c => c.id === current.parentId);
    }
    return null;
  }, [categoriesFlat, menuConfig]);

  const getAddonCategoryId = useCallback((itemCategoryId) => {
    if (!itemCategoryId) return null;

    const sectionName = getTopLevelSection(itemCategoryId);
    if (!sectionName) return null;

    const slug = sectionName
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "")
      .replace(/[^a-z0-9]/g, "");
    return `addons_${slug}`;
  }, [getTopLevelSection]);


  const fetchAddonData = useCallback(async (zoneConfigIdParam = zoneConfigId) => {
    if (!menuConfig) return { subcategories: [], items: [] };
    const cacheKey = `addonData_${zoneConfigIdParam ?? "all"}`;
const cachedAddon = menuCache.get(cacheKey, clientId);
if (cachedAddon) return cachedAddon;
    try {
      const [catRes, itemRes] = await Promise.all([
        axios.get(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/read_category?category_id=${addons}`,
          { headers: { Authorization: `Bearer ${token}` } }
        ),
        axios.get(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/read`,
          {
            headers: { Authorization: `Bearer ${token}` },
            params: {
              inventory_id: menuConfig.menuInventoryId,
              ...(zoneConfigIdParam !== null && zoneConfigIdParam !== undefined
                ? { zone_config_id: zoneConfigIdParam }
                : {})
            }
          }
        )
      ]);
      const addonsCategory = catRes.data.data?.[0];
      if (!addonsCategory) {
        return { subcategories: [], items: [] };
      }

      const subcats = addonsCategory.subCategories || [];
      const allItems = itemRes.data.data || [];
      const subcategoryIds = new Set(subcats.map(s => s.id));
      const subcategoryNames = new Set(subcats.map(s => (s.name || '').trim().toLowerCase()));

      const matchingAddons = allItems.filter(item => {
        const catVal = (item.category_id || '').trim().toLowerCase();
        return (
          catVal === 'addons' ||
          subcategoryIds.has(item.category_id) ||
          subcategoryNames.has(catVal)
        );
      });

      const seen = new Map();
      matchingAddons.forEach(item => {
        const key = (item.name || '').trim().toLowerCase();
        const itemZid = item.zone_config_id === null || item.zone_config_id === undefined
          ? 0
          : Number(item.zone_config_id);

        const existing = seen.get(key);
        if (!existing) {
          seen.set(key, { ...item, zone_config_id: itemZid });
          return;
        }

        const existingZid = existing.zone_config_id === null || existing.zone_config_id === undefined
          ? 0
          : Number(existing.zone_config_id);

        if (zoneConfigIdParam !== null && zoneConfigIdParam !== undefined) {
          if (itemZid === zoneConfigIdParam && existingZid !== zoneConfigIdParam) {
            seen.set(key, { ...item, zone_config_id: itemZid });
          } else if (itemZid === 0 && existingZid !== zoneConfigIdParam && existingZid !== 0) {
            seen.set(key, { ...item, zone_config_id: itemZid });
          }
        } else if (itemZid === 0 && existingZid !== 0) {
          seen.set(key, { ...item, zone_config_id: itemZid });
        }
      });
      menuCache.set(cacheKey,clientId,{ subcategories: subcats, items: Array.from(seen.values()) });
      return { subcategories: subcats, items: Array.from(seen.values()) };
    } catch (error) {
      console.warn('Addon fetch failed:', error);
      return { subcategories: [], items: [] };
    }
  }, [clientId, token, menuConfig, zoneConfigId]);

  useEffect(() => {
    fetchAddonData(zoneConfigId).then(({ subcategories, items }) => {
      setAddonSubcategories(subcategories);
      setAllAddonItems(items);
    });
  }, [zoneConfigId, selectedCategoryId, fetchAddonData]);

  useEffect(() => {
    fetchAddonData().then(({ subcategories, items }) => {
      setAddonSubcategories(subcategories);
      setAllAddonItems(items);
    });
  }, []);  
  const findDuplicateCodeItem = (code, excludeId = null) => {
    const codeStr = String(code ?? '').trim();
    if (!codeStr) return null;
  
    return allMenuItemsRaw.find(item => {
      const isBaseRecord =
        item.zone_config_id === 0 || item.zone_config_id === null || item.zone_config_id === undefined;
      const sameCode = String(item.code ?? '').trim() === codeStr;
      const isDifferentItem = Number(item.id) !== Number(excludeId);
      return isBaseRecord && sameCode && isDifferentItem;
    });
  };
  const openAddModal = () => {
    setNewItem({
      name: '', description: '', category_id: selectedCategoryId || '',
      unit_price: '', discount: '', code: '', unit: '',
      serving_quantity: "", serving_unit: "", line_item_id: [], inventory_id: 'menu', 
      zone_config_id: zoneConfigId || null,dietary_type: '', rentalTiers: {},
    });
    setNewItemImage(null);
    setNewItemImageUrl('');
    setShowAddModal(true);
  };

  // Determine if an item's category is a combo category
  const resolveCategoryIsCombo = (categoryId) => {
    if (!categoryId || !categoriesFlat?.length) return false;
    let currentId = categoryId;
    const visited = new Set();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const cat = categoriesFlat.find(c => c.id === currentId);
      if (!cat) break;
      if ((cat.name || '').toLowerCase().includes('combo')) return true;
      currentId = cat.parentId ?? null;
    }
    return false;
  };

  const handleItemClick = (item) => {
    // Use allMenuItemsRaw to get ALL zone variants for this item
    const allSiblings = allMenuItemsRaw.filter(m => Number(m.id) === Number(item.id));
    const baseRecord = allSiblings.find(m => m.zone_config_id === 0)
  ?? allSiblings.find(m => m.zone_config_id === null)
  ?? item;

    const zonePrices = {};
    allSiblings.filter(m => m.zone_config_id !== 0).forEach(m => { zonePrices[m.zone_config_id] = m.unit_price; });

    const resolvedCategoryId =
      categoriesFlat.find(c => c.id === baseRecord.category_id)?.id
      ?? categoriesFlat.find(
        c => c.name.toLowerCase() === (baseRecord.category_id || '').toLowerCase()
      )?.id
      ?? baseRecord.category_id;

    const slug = baseRecord.slug || '';
    const doubleUnderIdx = slug.lastIndexOf('__');
    const rawSuffix = doubleUnderIdx !== -1
    ? slug.slice(doubleUnderIdx + 2).toLowerCase()
    : '';
    const dietaryKeySet = new Set(
      dietaryOptions.map(d => d.toLowerCase().replace(/[-_\s]/g, ''))
    );
    // CHANGED: parse as array, not single string
    const timingsFromSlug = rawSuffix.split('+').filter(Boolean).filter(tok => tok !== 'unavailable' && tok !== 'allday' && !dietaryKeySet.has(tok));

    const dietaryFromSlug = getDietaryFromSlug({ ...baseRecord, category_id: resolvedCategoryId },dietaryOptions);

    setEditingItem({
      ...baseRecord,
      category_id: resolvedCategoryId,
      zonePrices,
      isCombo: resolveCategoryIsCombo(resolvedCategoryId),
      availability_time: timingsFromSlug,   // now an array
      dietary_type: dietaryFromSlug, 
      rentalTier: Array.isArray(baseRecord.recipe) && baseRecord.recipe.length > 0
      ? baseRecord.recipe[0]
      : {},
    });
    setShowEditModal(true);
  };

 const fetchUnits = useCallback(async () => {
  const cached = menuCache.get('units', clientId);
  if (cached) { setUnits(cached); return; }

  try {
    const res = await axios.get(
      `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/inventory/item-types?category_id=units`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const unitList = res.data?.data || [];
    setUnits(unitList);
    menuCache.set('units', clientId, unitList);
  } catch (err) {
    console.error("fetchUnits failed:", err);
    setUnits();
  }
}, [clientId, token]);
  useEffect(() => {
    fetchUnits();
  }, [fetchUnits]);

  const getCategoryIdByName = (categoryName) => {
    if (!categoryName) return null;
    return categoriesFlat.find(
      c => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase()
    )?.id || null;
  };

  const handleAddItem = async () => {
    if (isAddingItemRef.current) return; 
    if (newItem.code) {
      const duplicate = findDuplicateCodeItem(newItem.code);
      if (duplicate) {
        setDuplicateCodeAlert({
          message: `Code "${newItem.code}" is already used by "${duplicate.name}".`
        });
        return;
      }
    }
    isAddingItemRef.current = true;
    setIsAddingItem(true);
    menuCache.invalidate(clientId);
    try {
      let imageId = null;

      if (newItemImage) {
        imageId = await uploadImageToDocumentService(newItemImage);
      }

      const resolvedCat = categoriesFlat.find(
        c => c.id === newItem?.category_id
      );
      if (!resolvedCat) {
        console.error("Add failed: could not resolve category by ID", newItem?.category_id);
        return;
      }
      const finalCategoryId = resolvedCat.id;
      if (!finalCategoryId) return;

// AFTER
      const { dietary_type, rentalTier,...cleanNewItem } = newItem;
      const cleanedTier = buildRentalTier(rentalTier);
const slug = (() => {
  const parts = [];
  let currentId = finalCategoryId;
  const visited = new Set();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const cat = categoriesFlat.find(c => c.id === currentId);
    if (!cat) break;
    parts.unshift(toSlugSegment(cat.name));
    currentId = cat.parentId ?? cat.parent_id ?? null;
  }
  const itemPart = toSlugSegment(newItem.name);
  const normalizedDietary = (dietary_type || '').toLowerCase().replace(/[-_\s]/g, '');
  const base = [...parts, itemPart].filter(Boolean).join('_');

  const timingArr = Array.isArray(newItem.availability_time)
    ? newItem.availability_time.filter(Boolean)
    : (newItem.availability_time ? [newItem.availability_time] : []);

  const suffixParts = [
    ...(normalizedDietary ? [normalizedDietary] : []),
    ...timingArr,
  ].filter(Boolean);

  return suffixParts.length > 0 ? `${base}__${suffixParts.join('+')}` : base;
})();

      const created_by =
        currentUserId || localStorage.getItem("user_id") || "system";

      const basePrice = parseFloat(newItem.unit_price) || 0;
      const zonePrices = newItem.zonePrices || {};

      const basePayload = {
        ...cleanNewItem,
        client_id: clientId,
        category_id: finalCategoryId,
        image_id: imageId,
        realm: realm || newItem.realm || "",
        slug,
        unit_price: basePrice,
        discount: parseFloat(newItem.discount) || 0,
        code: newItem.code ? String(newItem.code).trim() : null,
        serving_quantity: newItem.serving_quantity
          ? parseFloat(newItem.serving_quantity)
          : null,
          unit: newItem.unit || null,
        serving_unit: newItem.serving_unit || null,
        availability: parseFloat(newItem.availability) || 0,
        created_by,
        updated_by: created_by,
        inventory_id: newItem.inventory_id,
        zone_config_id: 0, 
        recipe: cleanedTier ? [cleanedTier] : null,
      };

      // STEP 1: Create base record (zone_config_id = 0)
      const baseRes = await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create`,
        basePayload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      const sharedId = baseRes.data.data.id;

      // STEP 2: Create records for ALL sections
      if (sections && sections.length > 0) {
        for (const section of sections) {
          const configId = Number(section.id);
          const enteredPrice = zonePrices[configId];
          const finalPrice =
            enteredPrice !== "" && enteredPrice !== null && enteredPrice !== undefined
              ? parseFloat(enteredPrice)
              : basePrice;

          await axios.post(
            `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create`,
            {
              ...basePayload,
              id: sharedId,
              unit_price: finalPrice,
              zone_config_id: configId,
            },
            { headers: { Authorization: `Bearer ${token}` } }
          );
        }
      } else {
        console.warn("No sections found → skipping zone creation");
      }

      await fetchData({ silent: true });

      setShowAddModal(false);
      setNewItem({
        name: "",
        description: "",
        category_id: "",
        unit_price: "",
        discount: "",
        code: "",
        unit: "",
        line_item_id: [],
        zonePrices: {},
      });
      setNewItemImage(null);
      setNewItemImageUrl("");

    } catch (error) {
      console.error("Error adding item:", error);
    } finally {
    isAddingItemRef.current = false;
    setIsAddingItem(false);
  }
  };

  const handleEditItem = async () => {
    if (editingItem.code) {
      const duplicate = findDuplicateCodeItem(editingItem.code, editingItem.id);
      if (duplicate) {
        setDuplicateCodeAlert({
          message: `Code "${editingItem.code}" is already used by "${duplicate.name}". Item codes must be unique.`
        });
        return;
      }
    }
    menuCache.invalidate(clientId);
    try {
      let imageId = editingItem.image_id;
      if (editItemImage) imageId = await uploadImageToDocumentService(editItemImage);

      const resolvedCat = categoriesFlat.find(c => c.id === editingItem?.category_id);
      if (!resolvedCat) {
        console.error("Edit failed: could not resolve category", editingItem?.category_id);
        return;
      }
      const finalCategoryId = resolvedCat.id;
      if (!finalCategoryId) return;

      const { dietary_type, zonePrices: zp,rentalTier, ...cleanEditingItem } = editingItem;
      const cleanedTier = buildRentalTier(rentalTier);
      const slug = (() => {
        const parts = [];
        let currentId = finalCategoryId;
        const visited = new Set();
        while (currentId && !visited.has(currentId)) {
          visited.add(currentId);
          const cat = categoriesFlat.find(c => c.id === currentId);
          if (!cat) break;
          parts.unshift(toSlugSegment(cat.name));
          currentId = cat.parentId ?? cat.parent_id ?? null;
        }
      
        const itemPart = toSlugSegment(editingItem.name);
      
        const normalizedDietary = (dietary_type || '').toLowerCase().replace(/[-_\s]/g, '');
      
        const base = [...parts, itemPart].filter(Boolean).join('_');
      
        const timingArr = Array.isArray(editingItem.availability_time)
          ? editingItem.availability_time.filter(Boolean)
          : (editingItem.availability_time ? [editingItem.availability_time] : []);
      
        if ((editingItem.slug || '').endsWith('__unavailable') && timingArr.length === 0) {
          return `${base}__unavailable`;
        }
      
        const suffixParts = [
          ...(normalizedDietary ? [normalizedDietary] : []),
          ...timingArr,
        ].filter(Boolean);
      
        return suffixParts.length > 0 ? `${base}__${suffixParts.join('+')}` : base;
      })();
      const created_by =
      currentUserId || localStorage.getItem("user_id") || "system";
      const basePayload = {
        name: editingItem.name,
        description: editingItem.description || null,
        category_id: finalCategoryId,
        image_id: imageId || null,
        discount: Number(editingItem.discount) || 0,
        code: editingItem.code ? String(editingItem.code).trim() : null,
        unit: editingItem.unit || null,
        serving_quantity: editingItem.serving_quantity ? Number(editingItem.serving_quantity) : null,
        serving_unit: editingItem.serving_unit || null,
        line_item_id: Array.isArray(editingItem.line_item_id) && editingItem.line_item_id.length > 0
          ? editingItem.line_item_id : null,
        realm: editingItem.realm || 'restaurant',
        availability: Number(editingItem.availability) || 0,
        created_by:created_by,
        updated_by: currentUserId,
        slug, 
        client_id: clientId,
        inventory_id: editingItem.inventory_id,
        id: Number(editingItem.id),
        recipe: cleanedTier ? [cleanedTier] : null,
      };

      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
        { ...basePayload, unit_price: Number(editingItem.unit_price) || 0, zone_config_id: 0 },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      for (const section of sections) {
        const configId = Number(section.id);

        const existingZoneRecord = allMenuItemsRaw.find(
          m => Number(m.id) === Number(editingItem.id) && m.zone_config_id === configId
        );

        const enteredPrice = zp?.[configId];
        const finalPrice =
          enteredPrice !== '' && enteredPrice !== null && enteredPrice !== undefined
            ? parseFloat(enteredPrice)
            : existingZoneRecord
              ? Number(existingZoneRecord.unit_price)
              : Number(editingItem.unit_price) || 0;

              if (existingZoneRecord) {
                await axios.post(
                  `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
                  { ...basePayload, unit_price: finalPrice, zone_config_id: configId },
                  { headers: { Authorization: `Bearer ${token}` } }
                );
              } else {
                const enteredPrice = zp?.[configId];
                const hasExplicitPrice =
                  enteredPrice !== '' && enteredPrice !== null && enteredPrice !== undefined;
              
                if (hasExplicitPrice) {
                  await axios.post(
                    `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create`,
                    { ...basePayload, unit_price: parseFloat(enteredPrice), zone_config_id: configId },
                    { headers: { Authorization: `Bearer ${token}` } }
                  );}}}
      if (editingItem?.image_id) {
        imageCache.remove(clientId, editingItem.image_id);
      }
      await fetchData({ silent: true });
      setShowEditModal(false);
      setEditingItem(null);
      setEditItemImage(null);
      setEditItemImageUrl('');
    } catch (error) {
      console.error('Error updating item:', error);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (quickCatRef.current && !quickCatRef.current.contains(event.target)) { }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

const getAllDescendantCategoryIds = (categoryId, categoryTree) => {
    if (!categoryId) return [];
    const descendants = [categoryId];
    const findCategory = (cats, id) => {
      for (const cat of cats) {
        if (cat.id === id) return cat;
        if (cat.children) { const found = findCategory(cat.children, id); if (found) return found; }
      }
      return null;
    };
    const collectDescendants = (cat) => {
      cat.children?.forEach(child => { descendants.push(child.id); collectDescendants(child); });
    };
    const category = findCategory(categoryTree, categoryId);
    if (category) collectDescendants(category);
    return descendants;
  };

  const getFilteredItems = () => {
    if (!menuItems.length) return [];

    const normalize = (str) => (str || '').toLowerCase().replace(/[-_\s]/g, '');
    const q = (searchQuery || '').trim().toLowerCase();

    let items = menuItems;

    // ── 1. Dietary filter — uses getDietaryFromSlug (slug-segment based) ──
    if (selectedDietary) {
      items = items.filter(item => {
        const dietary = getDietaryFromSlug(item,dietaryOptions);
        return dietary !== null && normalize(dietary) === normalize(selectedDietary);
      });
    }

    // ── 2. Search filter ──
    if (q.length > 0) {
      items = items.filter(item =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        String(item.code || '').toLowerCase().includes(q)
      );
    }

    // ── 3. Category tree filter ──
    if (selectedCategoryId) {
      const allowedCategoryIds = getAllDescendantCategoryIds(selectedCategoryId, categories);

      items = items.filter(item => {
        const resolvedId =
          categoriesFlat.find(c => c.id === item.category_id)?.id
          ?? categoriesFlat.find(
            c => c.name.toLowerCase() === String(item.category_id || '').toLowerCase()
          )?.id;

        return resolvedId ? allowedCategoryIds.includes(resolvedId) : false;
      });
    }

    // ── 4. Zone filter ──
    if (zoneConfigId !== null) {
      return items.filter(item => item.zone_config_id === zoneConfigId);
    }

    // ── 5. "All zones" dedup — prefer base record (zone_config_id === 0) ──
    const seen = new Map();

    items.forEach(item => {
      const existing = seen.get(item.id);
      if (!existing) {
        seen.set(item.id, item);
      } else {
        if (item.zone_config_id === 0 || item.zone_config_id === null) {
          seen.set(item.id, item);
        }
      }
    });

    // Sort by id to guarantee same order across all zones
    return Array.from(seen.values()).sort((a, b) => Number(a.id) - Number(b.id));
  };

  const filteredItems = getFilteredItems();
  const sortedItems = [...filteredItems].sort((a, b) => {
    const aActive = isItemActive(a.slug, timingOptions);
    const bActive = isItemActive(b.slug, timingOptions);
    if (bActive !== aActive) return bActive - aActive; 
   return (a.name || '').localeCompare(b.name || '');             
  });
  const uploadImageToDocumentService = async (imageFile) => {
    const formData = new FormData();
    formData.append("file", imageFile);
    formData.append("description", "Menu item image");
    formData.append("category_id", "menu_images");
    formData.append("realm", "menu");
    formData.append("created_by", localStorage.getItem("user_id") || "system");
    const response = await axios.post(
      `${import.meta.env.VITE_API_DOCUMENT_SERVICE_URL}/${clientId}/document/upload`,
      formData, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/form-data" } }
    );
    return response.data.data.id;
  };
  const dietaryCounts = React.useMemo(() => {
    const counts = {};
    const seen = new Set();
    menuItems.forEach(item => {
      // respect the selected zone tab; otherwise count each item once
      if (zoneConfigId !== null && item.zone_config_id !== zoneConfigId) return;
      if (zoneConfigId === null) {
        if (seen.has(item.id)) return;
        seen.add(item.id);
      }
      const key = getDietaryFromSlug(item, dietaryOptions);
      if (key) counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }, [menuItems, zoneConfigId, dietaryOptions]);
  const handleDeleteItem = async () => {
    menuCache.invalidate(clientId);
    try {
      const deletedItemId = deleteTarget.id;
      // ✅ Send zone_config_id: 0 — backend will now delete ALL variants for this id
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/delete`,
        { id: deletedItemId, zone_config_id: 0 },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      // Clean up line_item_id references in other items
      const itemsToUpdate = menuItems.filter(
        item => Array.isArray(item.line_item_id) && item.line_item_id.includes(deletedItemId)
      );
      if (itemsToUpdate.length > 0) {
        await Promise.all(itemsToUpdate.map(item => axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
          { ...item, line_item_id: item.line_item_id.filter(id => id !== deletedItemId), client_id: clientId },
          { headers: { Authorization: `Bearer ${token}` } }
        )));
      }
      if (deleteTarget?.image_id) {
        imageCache.remove(clientId, deleteTarget.image_id);
      }
      await fetchData({ silent: true });
      const { subcategories, items } = await fetchAddonData();
      setAddonSubcategories(subcategories);
      setAllAddonItems(items);
      setShowDeleteModal(false);
      setDeleteTarget(null);
    } catch (error) {
      console.error('Error deleting item:', error);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedRows.length === 0) return;
    menuCache.invalidate(clientId);

    try {
      selectedRows.forEach(id => {
        const item = menuItems.find(i => i.id === id);
        if (item?.image_id) imageCache.remove(clientId, item.image_id);
      });
      // ✅ Backend now deletes all zone variants — just send id + zone_config_id: 0
      await Promise.all(selectedRows.map(id => axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/delete`,
        { id, zone_config_id: 0 },
        { headers: { Authorization: `Bearer ${token}` } }
      )));

      const itemsToUpdate = menuItems.filter(item =>
        Array.isArray(item.line_item_id) &&
        item.line_item_id.some(addonId => selectedRows.includes(addonId))
      );
      if (itemsToUpdate.length > 0) {
        await Promise.all(itemsToUpdate.map(item => axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
          { ...item, line_item_id: item.line_item_id.filter(id => !selectedRows.includes(id)), client_id: clientId },
          { headers: { Authorization: `Bearer ${token}` } }
        )));
      }

      await fetchData({ silent: true });
      setSelectedRows([]);
      setSelectAllChecked(false);
    } catch (error) {
      console.error('Error deleting items:', error);
    }
  };
  const normKey = (s) => String(s || '').toLowerCase().replace(/[-_\s]/g, '');
  const timingKeyOf = (t) =>
    String(typeof t === 'string' ? t : (t?.name ?? t?.label ?? t?.id ?? '')).toLowerCase();
  
  // Leaf categories with a readable path, for the bulk category dropdown
  const categoryOptions = React.useMemo(() => {
    const parentIds = new Set(categoriesFlat.map(c => c.parentId ?? c.parent_id).filter(Boolean));
    const pathOf = (cat) => {
      const names = [];
      let cur = cat;
      const visited = new Set();
      while (cur && !visited.has(cur.id)) {
        visited.add(cur.id);
        names.unshift(cur.name);
        cur = categoriesFlat.find(c => c.id === (cur.parentId ?? cur.parent_id));
      }
      return names.slice(1).join(' › ') || cat.name; // drop root
    };
    return categoriesFlat
      .filter(c => !parentIds.has(c.id))
      .map(c => ({ id: c.id, label: pathOf(c) }));
  }, [categoriesFlat]);
  
  // Current category / dietary / timings of an item (same parsing as handleItemClick)
  const getBulkMeta = (item) => {
    const categoryId =
      categoriesFlat.find(c => c.id === item.category_id)?.id
      ?? categoriesFlat.find(c => c.name.toLowerCase() === String(item.category_id || '').toLowerCase())?.id
      ?? item.category_id;
  
    const slug = item.slug || '';
    const idx = slug.lastIndexOf('__');
    const raw = idx !== -1 ? slug.slice(idx + 2).toLowerCase() : '';
    const dietaryKeys = new Set(dietaryOptions.map(normKey));
    const timings = raw.split('+').filter(Boolean)
      .filter(t => t !== 'unavailable' && t !== 'allday' && !dietaryKeys.has(t));
  
    return {
      categoryId,
      dietary: getDietaryFromSlug({ ...item, category_id: categoryId }, dietaryOptions) || '',
      timings,
    };
  };
  
  const buildItemSlug = ({ categoryId, name, dietary, timings, unavailable }) => {
    const parts = [];
    let currentId = categoryId;
    const visited = new Set();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const cat = categoriesFlat.find(c => c.id === currentId);
      if (!cat) break;
      parts.unshift(toSlugSegment(cat.name));
      currentId = cat.parentId ?? cat.parent_id ?? null;
    }
    const base = [...parts, toSlugSegment(name)].filter(Boolean).join('_');
    if (unavailable) return `${base}__unavailable`;
    const suffix = [normKey(dietary), ...(timings || [])].filter(Boolean);
    return suffix.length ? `${base}__${suffix.join('+')}` : base;
  };
// Find and replace the entire handleBulkUpdate function:
const handleBulkUpdate = async () => {
  if (selectedRows.length === 0) return;
  if (!window.confirm(`Update ${selectedRows.length} selected item(s)?`)) return;
  menuCache.invalidate(clientId);

  try {
    for (const id of selectedRows) {
      const edited = bulkEditData[id] || {};
      const baseItem = menuItems.find(
        item => item.id === id && (item.zone_config_id === 0 || item.zone_config_id === null)
      ) || allMenuItemsRaw.find(
        item => Number(item.id) === Number(id) && (item.zone_config_id === 0 || item.zone_config_id == null)
      );
      if (!baseItem) continue;

      const meta = getBulkMeta(baseItem);
      const has = (k) => edited[k] !== undefined;

      const finalCategoryId = has('category_id') ? edited.category_id : meta.categoryId;
      const finalDietary    = has('dietary_type') ? edited.dietary_type : meta.dietary;
      const finalTimings    = has('availability_time') ? edited.availability_time : meta.timings;
      const finalAvailability = has('availability')
        ? (Number(edited.availability) || 0)
        : (Number(baseItem.availability) || 0);

      // Only rebuild the slug if something slug-related was touched
      const slugTouched = has('category_id') || has('dietary_type') || has('availability_time') || has('availability');
      const slug = slugTouched
        ? buildItemSlug({
            categoryId: finalCategoryId,
            name: baseItem.name,                 // name is never changed here
            dietary: finalDietary,
            timings: finalTimings,
            unavailable: finalAvailability === 0,
          })
        : baseItem.slug;

      // WHITELIST: name, description and code are deliberately NOT taken from `edited`
      const mergedItem = {
        ...baseItem,
        client_id: clientId,
        updated_by: currentUserId || baseItem.updated_by,
        category_id: finalCategoryId,
        slug,
        availability: finalAvailability,
        discount: has('discount') ? (Number(edited.discount) || 0) : baseItem.discount,
        unit_price: has('unit_price') && edited.unit_price !== ''
          ? parseFloat(edited.unit_price)
          : baseItem.unit_price,
        line_item_id: has('line_item_id')
          ? (edited.line_item_id.length > 0 ? edited.line_item_id : null)
          : baseItem.line_item_id,
      };
      delete mergedItem.dietary_type;

      const zp = edited.zonePrices || {};

      // Base record
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
        { ...mergedItem, zone_config_id: 0 },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Existing zone variants: sync shared fields, apply zone price if entered
      const zoneVariants = allMenuItemsRaw.filter(
        m => Number(m.id) === Number(id) && m.zone_config_id !== 0 && m.zone_config_id !== null
      );
      for (const zoneRecord of zoneVariants) {
        const configId = Number(zoneRecord.zone_config_id);
        const entered = zp[configId];
        const finalPrice =
          entered !== '' && entered !== null && entered !== undefined
            ? parseFloat(entered)
            : Number(zoneRecord.unit_price);

        await axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
          { ...mergedItem, id: Number(id), unit_price: finalPrice, zone_config_id: configId },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      // Zones without a record yet but with an entered price → create
      for (const [configId, price] of Object.entries(zp)) {
        if (price === '' || price === null || price === undefined) continue;
        if (zoneVariants.some(m => Number(m.zone_config_id) === Number(configId))) continue;
        await axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create`,
          { ...mergedItem, id: Number(id), unit_price: parseFloat(price), zone_config_id: Number(configId) },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
    }

    await fetchData({ silent: true });
    setShowBulkModal(false);
    setSelectedRows([]);
    setBulkEditData({});
    setSelectAllChecked(false);
    setImportSuccess(`${selectedRows.length} item(s) updated successfully`);
    setTimeout(() => setImportSuccess(null), 3000);
  } catch (error) {
    console.error('Error updating items:', error);
  }
};

  const hasRestoredRef = useRef(false);
  useEffect(() => {
    if (hasRestoredRef.current) return; 
    if (!categories?.length) return;
    const saved = savedCategoryRef.current;
    if (!saved) return;

    const findNode = (nodes, id) => {
      for (const node of nodes) {
        if (node.id === id) return node;
        if (node.children?.length) { const found = findNode(node.children, id); if (found) return found; }
      }
      return null;
    };

    // Find the saved node
    const node = findNode(categories, saved);
    if (!node) return;

    // Find its parent (first level under root)
    const findParentAtLevel = (nodes, targetId, parentNode = null, level = 0) => {
      for (const n of nodes) {
        if (n.id === targetId) {
          // Return the parent at level 1 (AC/Non-AC level)
          return level === 2 ? parentNode : n;
        }
        if (n.children?.length) {
          const found = findParentAtLevel(n.children, targetId, n, level + 1);
          if (found) return found;
        }
      }
      return null;
    };
    const parentCategory = findParentAtLevel(categories, saved);
    if (parentCategory) {
      setSelectedCategoryId(parentCategory.id);
      localStorage.setItem("menu_selected_category", parentCategory.id);
      setSidebarCategories([parentCategory]);hasRestoredRef.current = true;
    }
  }, [categories]);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      const t = setTimeout(() => searchInputRef.current.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setSearchOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const getSelectedCategoryNameById = () => {
    if (!selectedCategoryId) return 'All Categories';
    return categoriesFlat.find(c => c.id === selectedCategoryId)?.name || 'All Categories';
  };

  useEffect(() => {
    if (!selectedCategoryId) setSidebarCategories(categories);
  }, [selectedCategoryId, categories]);

  const zoneOptions = [
  { value: 'all', label: 'All' },
  ...sections.map((s) => ({ value: String(s.id), label: `${s.zone} - ${s.section}` })),
];

const dietarySelectOptions = [
  { value: 'all', label: `All (${menuItems.length})` },
  ...dietaryOptions.map((type) => {
    const key = type.toLowerCase().replace(/[-_\s]/g, '');
    return { value: key, label: `${type} (${dietaryCounts[key] || 0})` };
  }),
];

  return (
    <div className="h-[90vh] bg-canvas overflow-hidden">
      <div className="mx-auto p-2">
        <div className="lg:grid lg:grid-cols-4 gap-2">
          {/* Sidebar */}
          <div className="lg:col-span-1">
            <div className="lg:sticky lg:top-2">
              <MenuCategoryTree categories={categories}  selectedCategoryId={selectedCategoryId} onSelectCategory={(id) => {
                                setSelectedCategoryId(id);
                                localStorage.setItem("menu_selected_category", id);}}
              clientId={clientId} token={token} onCategoriesUpdate={() => fetchData({ silent: true })} menuConfig={menuConfig} />
            </div>
          </div>

          <div className="lg:col-span-3 ui-panel !mb-0 h-[88.5vh] flex flex-col">
                        <div className="ui-tabs max-md:hidden">
              <button  onClick={() => setZoneConfigId(null)}
                className={`ui-tab ${zoneConfigId === null ? "ui-tab-active" : ""}`}>
                All
              </button>

              {sections.map((s) => (
                <button  key={s.id} onClick={() => setZoneConfigId(s.id)}
                  className={`ui-tab ${zoneConfigId === s.id ? "ui-tab-active" : ""}`}>
                  {s.zone} - {s.section}
                </button>
              ))}
            </div>
            <div className="flex gap-1 overflow-x-auto whitespace-nowrap max-md:hidden">
              <button  onClick={() => setSelectedDietary(null)}  className={`ui-tab ${!selectedDietary? "ui-tab-active": ''}`}>
                        All ({menuItems.length})
              </button>
              {dietaryOptions.map(type => {
                const key = type.toLowerCase().replace(/[-_\s]/g, '');
                return (
                <button key={key} onClick={() => setSelectedDietary(selectedDietary === key ? null : key)}
                        className={`ui-tab ${selectedDietary === key? "ui-tab-active": ''}`}>
                          {dietaryColorMap[key] && (
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dietaryColorMap[key]}`} />)}
                            {type} ({dietaryCounts[key] || 0})
                </button> );})}
            </div>

            {/* Mobile filters: search + zone + dietary side by side */}
            <div className="grid grid-cols-[1.3fr_1fr_1fr] items-end gap-2 mb-3 md:hidden">
              <div className="relative min-w-0">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                <input  type="text"  value={searchQuery}  onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search…"
                        aria-label="Search items"
                        className="ui-input"/>
              </div>
              <HRSelect
                label="Zones"
                value={zoneConfigId === null ? 'all' : String(zoneConfigId)}
                options={zoneOptions}
                onChange={(v) => setZoneConfigId(v === 'all' ? null : (sections.find((s) => String(s.id) === String(v))?.id ?? null))}
              />
              <HRSelect
                label="Type"
                align="right"
                value={selectedDietary ?? 'all'}
                options={dietarySelectOptions}
                onChange={(v) => setSelectedDietary(v === 'all' ? null : v)}
              />
            </div>

            {/* Header */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between mb-4">
              <div className="flex-shrink-0 flex items-center gap-2">
                  {/* <h2 className="text-panel-title text-brand-dark">
                    {getSelectedCategoryNameById() || 'All Categories'}
                    <span className="text-ui-sm ml-2 font-normal text-ink-muted">({filteredItems.length})</span>
                  </h2> */}
                {isComboCategory && (
                  <span className="ui-pill border border-brand-line">
                    Combo
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 mt-2 sm:flex-row sm:items-center sm:justify-end lg:flex-nowrap lg:gap-2">
                <div className="relative w-full sm:w-56 max-md:hidden">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                  <input  ref={searchInputRef}  type="text"  value={searchQuery}  onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search items…"
                          className="ui-input"/>
                </div>
                <div className="flex gap-2 flex-wrap justify-end">
                    <button onClick={() => setShowMenuConfig(true)} className="ui-btn ui-btn-config">
                    <IoSettingsOutline /> <span>Config</span>
                    </button>
                  <button onClick={openAddModal} className="ui-btn ui-btn-add">
                    <Plus size={14} /><span>{isComboCategory ? 'Add Combo' : 'Add Item'}</span>
                  </button>
                  <button onClick={() => setShowBulkModal(true)} className="ui-btn ui-btn-update">
                    <Edit size={14} /><span className="hidden sm:inline">Bulk Update</span>
                  </button>
                  <MenuExcelTools clientId={clientId} token={token} realm={realm} menuConfig={menuConfig}
                                  categoriesFlat={categoriesFlat} sections={sections} allMenuItemsRaw={allMenuItemsRaw}
                                  dietaryOptions={dietaryOptions} timingOptions={timingOptions} selectedCategoryId={selectedCategoryId}
                                  fetchData={fetchData} />
                </div>
              </div>
            </div>

            
{/* Items Grid */}
            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-tiles gap-tiles">
                {sortedItems.map((item) => {
                  const discountPercent = item.discount && Number(item.discount) > 0
                    ? Number(item.discount).toFixed(0) : null;
                  const dietary = getDietaryFromSlug(item,dietaryOptions);
                  const dietaryColor = dietary ? (dietaryColorMap[dietary] || 'bg-transparent') : 'bg-transparent';
                  const active = isItemActive(item.slug, timingOptions);
                  return (
                    <div key={item.id}
                      className={`ui-card relative flex gap-2 items-center p-1 group overflow-hidden
                      ${active ? "" : "opacity-40 grayscale"}
                    `}                    >

                      <div className={`w-[3px] h-full rounded-l-panel ${dietaryColor}`} /> <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] opacity-0 pointer-events-none z-10 group-hover:animate-overlayFade" />

                      {getNonPackagingAddonCount(item) > 0 && (
                        <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 bg-brand-pill text-brand-dark border border-brand-line text-micro font-bold px-1.5 py-0.5 rounded-badge z-10">
                          <Plus size={10} /><span>{getNonPackagingAddonCount(item)} add-ons</span>
                          </div>
                        )}
                      <div className="relative w-10 h-12 md:h-16 md:w-14 rounded-button-sm overflow-hidden shrink-0 bg-brand-light">
                        {discountPercent && (
                          <div className="absolute top-1 left-1 bg-brand text-text-white text-micro font-bold px-1 rounded-badge z-10">
                            {discountPercent}% OFF
                          </div>
                        )}
                        <MenuImagePreview clientId={clientId} imageId={item.image_id} token={token} alt={item.name}
                          baseUrl={import.meta.env.VITE_API_DOCUMENT_SERVICE_URL} className="w-full h-full object-cover"
                          urlBuilder={({ baseUrl, clientId, imageId }) => `${baseUrl}/${clientId}/document/download?doc_id=${imageId}`} />
                      </div>

                      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => handleItemClick(item)}>
                        <h3 className="text-ui md:text-body-sm font-bold text-ink line-clamp-2 truncate"title={item.name}>{item.name}</h3>
                        {/* {item.description && <p className="text-ui-sm text-ink-muted line-clamp-1">{item.description}</p>} */}
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <div className="flex items-center gap-2">
                            {discountPercent ? (
                              <>
                                <span className="text-body-sm font-bold text-brand-dark">
                                  ₹{(item.unit_price * (1 - Number(item.discount) / 100)).toFixed(0)}
                                </span>
                                <span className="text-ui line-through text-ink-muted">₹{item.unit_price}</span>
                              </>
                            ) : (
                              <span className="text-body-sm font-bold text-brand-dark">₹{item.unit_price}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-20">
                            <button className="bg-brand text-text-white p-1 rounded-full hover:scale-110"
                              onClick={(e) => { e.stopPropagation(); handleItemClick(item); }}>
                              <Edit size={10} />
                            </button>
                            <button className="bg-surface text-brand-dark border border-brand-line p-1 rounded-full hover:scale-110"
                              onClick={(e) => { e.stopPropagation(); setDeleteTarget(item); setShowDeleteModal(true); }}>
                              <Trash2 size={10} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Modal */}
      {showDeleteModal && deleteTarget && (
        <div className="ui-backdrop font-sans">
          <div className="flex flex-col w-full max-w-modal overflow-hidden bg-surface border border-line border-t-panel border-t-line-panel rounded-modal-lg shadow-modal-lg text-ink animate-scale-in" role="dialog" aria-modal="true" aria-label="Confirm delete">
            <div className="flex items-center justify-between gap-item px-modal py-item bg-brand-light border-b border-brand-line shrink-0">
              <h3 className="text-panel-title text-brand-dark">Confirm Delete</h3>
            </div>
            <div className="px-modal py-card">
              <p className="text-ui text-ink-muted">
                Are you sure you want to delete <strong className="text-brand-dark">{deleteTarget.name}</strong>? This action cannot be undone.
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-item-sm px-modal py-item bg-canvas border-t border-line shrink-0">
              <button onClick={() => setShowDeleteModal(false)} className="ui-btn">Cancel</button>
              <button onClick={handleDeleteItem} className="ui-btn ui-btn-danger">Delete</button>
            </div>
          </div>
        </div>
      )}
      {importSuccess && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-panel bg-state-vacant text-text-white shadow-modal animate-slideUp">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
          <span className="text-ui font-semibold">{importSuccess}</span>
          <button
            onClick={() => setImportSuccess(null)}
            className="ml-1 opacity-70 hover:opacity-100 transition-opacity"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      )}
      {/* Duplicate Code Alert Modal */}
{duplicateCodeAlert && (
  <div className="ui-backdrop font-sans">
    <div className="flex flex-col w-full max-w-modal overflow-hidden bg-surface border border-line border-t-panel border-t-line-panel rounded-modal-lg shadow-modal-lg text-ink animate-scale-in" role="dialog" aria-modal="true" aria-label="Duplicate item code">
      <div className="flex items-center gap-3 px-modal py-item border-b border-brand-line bg-brand-light">
        <div className="w-9 h-9 rounded-full bg-state-occupied-bg text-state-occupied flex items-center justify-center shrink-0">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <div>
          <h3 className="text-panel-title text-brand-dark">Duplicate item code</h3>
          <p className="text-micro text-ink-muted mt-0.5">This code is already in use</p>
        </div>
      </div>

      <div className="px-modal py-card">
        <p className="text-ui text-ink-muted leading-relaxed">
          {duplicateCodeAlert.message}
        </p>
      </div>

      <div className="flex justify-end px-modal py-item bg-canvas border-t border-line">
        <button
          onClick={() => setDuplicateCodeAlert(null)}
          className="ui-btn ui-btn-add"
        >
          Got it
        </button>
      </div>
    </div>
  </div>
)}  
      <UniversalAddModal clientId={clientId}  token={token}  showModal={showAddModal} setShowModal={setShowAddModal} modalType="menu"
                         newItem={newItem} setNewItem={setNewItem} selectedCategoryId={selectedCategoryId} categories={categories} 
                         addonSubcategories={addonSubcategories} allAddonItems={allAddonItems}newItemImage={newItemImage} 
                         setNewItemImage={setNewItemImage} newItemImageUrl={newItemImageUrl} setNewItemImageUrl={setNewItemImageUrl}
                         handleAddItem={handleAddItem} getCategoryIdByName={getCategoryIdByName} inventoryIds={inventoryIds} getAddonCategoryId={getAddonCategoryId}
                         fetchAddonData={fetchAddonData} setAddonSubcategories={setAddonSubcategories} setAllAddonItems={setAllAddonItems}
                         units={units} normalizedRealm={normalizedRealm} isComboCategory={isComboCategory} dedupedMenuItems={dedupedMenuItems}
                         categoriesFlat={categoriesFlat} dietaryColorMap={dietaryColorMap} isSubmitting={isAddingItem} />

      <UniversalEditModal showModal={showEditModal} setShowModal={setShowEditModal} modalType="menu" editingItem={editingItem} 
                          setEditingItem={setEditingItem} categories={categories} addonSubcategories={addonSubcategories} 
                          allAddonItems={allAddonItems} editItemImage={editItemImage} setEditItemImage={setEditItemImage} 
                          editItemImageUrl={editItemImageUrl} setEditItemImageUrl={setEditItemImageUrl} handleEditItem={handleEditItem} 
                          clientId={clientId} token={token} inventoryIds={inventoryIds} getAddonCategoryId={getAddonCategoryId}
                          fetchAddonData={fetchAddonData} setAddonSubcategories={setAddonSubcategories} setAllAddonItems={setAllAddonItems}
                          units={units} normalizedRealm={normalizedRealm} dedupedMenuItems={dedupedMenuItems}
                          categoriesFlat={categoriesFlat}dietaryColorMap={dietaryColorMap}  />

      <UniversalBulkUpdateModal clientId={clientId} token={token} menuItems={allMenuItemsRaw} showModal={showBulkModal} 
                                setShowModal={setShowBulkModal} modalType="menu" filteredItems={filteredItems} selectedRows={selectedRows} 
                                setSelectedRows={setSelectedRows} selectAllChecked={selectAllChecked} setSelectAllChecked={setSelectAllChecked}
                                bulkEditData={bulkEditData} setBulkEditData={setBulkEditData} handleBulkUpdate={handleBulkUpdate} 
                                handleBulkDelete={handleBulkDelete} addonSubcategories={addonSubcategories} allAddonItems={allAddonItems}
                                categoryOptions={categoryOptions} getItemMeta={getBulkMeta} dietaryChoices={dietaryOptions} timingChoices={timingOptions} />
      <MenuConfigModal  show={showMenuConfig}  onClose={() => setShowMenuConfig(false)}  clientId={clientId}  token={token}/>
    </div>
  );
};

export default MenuManagement;
